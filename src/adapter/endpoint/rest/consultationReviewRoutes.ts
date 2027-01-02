import type { ConsultationManagementRepositories } from "../../../domain/usecase/consultationManagementPorts";
import { Hono, type Context } from "hono";
import type {
	Consultation,
	ConsultationSummary,
	MaskDecision,
	MaskKind,
	SpeakerRef,
} from "../../../domain/consultation/types";
import type { PermissionKey } from "../../../domain/entity/Permission";
import type { ConsultationRepositories } from "../../../domain/usecase/consultationPorts";
import {
	assignPassageSpeaker,
	assignPassageAddressee,
	listConsultationPassages,
	savePassageText,
	saveExpertNote,
	type PassageReviewDeps,
	type PassageTextReviewDeps,
} from "../../../domain/usecase/ConsultationPassageReview";
import {
	addManualMask,
	decideConsultationMask,
	listConsultationMasks,
	type MaskReviewDeps,
} from "../../../domain/usecase/ConsultationMaskReview";
import {
	changeConsultationStatus,
	type ConsultationIndexOutcome,
	type ConsultationStatusChangeDeps,
	type ConsultationStatusTarget,
} from "../../../domain/usecase/ConsultationStatusChange";
import {
	saveConsultationSummary,
	type SummaryFields,
} from "../../../domain/usecase/ConsultationSummaryReview";
import type {
	ConsultationReviewFailure,
	ConsultationReviewResult,
} from "../../../domain/usecase/ConsultationReviewResult";
import {
	runConsultationTranscriptionSteps,
	type TranscriptionDependencies,
} from "../../../domain/usecase/consultationTranscription";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { createAuth, errorResponse, readJson } from "./auth";
import type { KnowledgeDeps } from "./restTypes";
import { listRecordableUsers } from "./consultationViewer";

export type ConsultationReviewRepositories = {
	consultations: Pick<
		ConsultationRepositories["consultations"],
		"findById" | "updateStatus"
	>;
	recordings: Pick<
		ConsultationRepositories["recordings"],
		"findActive" | "update"
	>;
	passages: Pick<
		ConsultationRepositories["passages"],
		| "listByConsultation"
		| "findById"
		| "updateSpeaker"
		| "updateAddressee"
		| "updateExpertNote"
		| "updateTextAndMasks"
		| "updateMaskedText"
		| "compareAndSetMaskedText"
		| "maxSequence"
		| "insertMany"
	>;
	chunks: Pick<
		ConsultationRepositories["chunks"],
		"listByRecording" | "markTranscribed"
	>;
	objects: Pick<ConsultationRepositories["objects"], "get">;
	aiUsage: Pick<ConsultationRepositories["aiUsage"], "record">;
	participants: Pick<
		ConsultationRepositories["participants"],
		"listByConsultation" | "findById"
	>;
	masks: Pick<
		ConsultationRepositories["masks"],
		"listByConsultation" | "findById" | "insertMany" | "updateDecision"
	>;
	summaries: Pick<ConsultationRepositories["summaries"], "find" | "upsert">;
};

export type ConsultationReviewDeps = KnowledgeDeps & {
	consultationRepositories: ConsultationReviewRepositories;
	consultation: {
		referenceDocuments: Pick<
			ConsultationManagementRepositories["referenceDocuments"],
			"listByConsultation"
		>;
	};
	indexConsultationPassages: (
		consultation: Consultation,
	) => Promise<ConsultationIndexOutcome>;
	newId: () => string;
};

const MASK_KINDS: readonly MaskKind[] = [
	"personName",
	"address",
	"phone",
	"other",
];
const MASK_DECISIONS: readonly MaskDecision[] = [
	"accepted",
	"rejected",
	"proposed",
];
const STATUS_TARGETS: readonly ConsultationStatusTarget[] = [
	"registered",
	"transcribing",
	"confirmed",
];
const FAILURE_HTTP_STATUS: Record<
	ConsultationReviewFailure["status"],
	ContentfulStatusCode
> = {
	forbidden: 403,
	notFound: 404,
	invalidRequest: 400,
	invalidReference: 422,
	stateConflict: 409,
	maskConflict: 409,
	confirmationIncomplete: 409,
	aiUnavailable: 503,
	aiDailyLimit: 503,
};

function summaryView(summary: ConsultationSummary) {
	return {
		desireText: summary.desireText,
		decisionText: summary.decisionText,
		decisionReasonText: summary.decisionReasonText,
		nextActionText: summary.nextActionText,
		source: summary.source,
		updatedAt: summary.updatedAt,
	};
}

export function createConsultationReviewRoutes(deps: ConsultationReviewDeps) {
	const app = new Hono();
	const auth = createAuth(deps);
	const repositories = deps.consultationRepositories;

	app.get("/speaker-options", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "reviewConsultation")))
			return errorResponse(context, "forbidden", 403);
		const users = await listRecordableUsers(deps, current.tenant.id);
		const tenantUsers = await deps.users.listByTenant(current.tenant.id);
		const addressees = [];
		for (const user of tenantUsers) {
			if (user.status !== "active") continue;
			const visible =
				user.organizationId === null
					? await auth.permittedWholeTenant(current, "reviewConsultation")
					: await auth.permittedForOrganization(
							current,
							"reviewConsultation",
							user.organizationId,
						);
			if (visible) addressees.push({ id: user.id, name: user.name });
		}
		return context.json({
			users: users.map(({ id, name }) => ({ id, name })),
			addressees,
		});
	});

	async function userHasPermission(
		userId: string,
		tenantId: string,
		permissions: PermissionKey[],
	) {
		const roles = await deps.roles.listByTenant(tenantId);
		const grants = await deps.grants.listByUser(userId);
		return grants.some((grant) =>
			roles.some(
				(role) =>
					role.id === grant.roleId &&
					(role.fixed !== null ||
						permissions.some((permission) =>
							role.permissions.includes(permission),
						)),
			),
		);
	}

	const passageDeps: PassageReviewDeps = {
		repositories: {
			passages: repositories.passages,
			participants: repositories.participants,
			masks: repositories.masks,
		},
		addresseeAllowed: async (userId, tenantId) => {
			const user = await deps.users.findById(userId);
			return (
				user !== null && user.tenantId === tenantId && user.status === "active"
			);
		},
		staffNameOf: async (userId) => {
			const user = await deps.users.findById(userId);
			if (user === null) throw new Error(`speaker user ${userId} is missing`);
			return user.name;
		},
		staffSpeakerAllowed: async (userId) => {
			const user = await deps.users.findById(userId);
			if (user === null) return false;
			return userHasPermission(userId, user.tenantId, [
				"recordConsultation",
				"reviewConsultation",
			]);
		},
	};
	const passageTextDeps: PassageTextReviewDeps = {
		...passageDeps,
		repositories: { ...passageDeps.repositories, masks: repositories.masks },
	};
	const maskDeps: MaskReviewDeps = {
		repositories: {
			masks: repositories.masks,
			passages: repositories.passages,
		},
		newId: deps.newId,
	};
	const statusDeps: ConsultationStatusChangeDeps = {
		repositories: {
			consultations: repositories.consultations,
			recordings: repositories.recordings,
			passages: repositories.passages,
			masks: repositories.masks,
			summaries: repositories.summaries,
		},
		nowIso: () => deps.clock.nowIso(),
		indexPassages: deps.indexConsultationPassages,
	};
	const summaryDeps = {
		repositories: { summaries: repositories.summaries },
		nowIso: () => deps.clock.nowIso(),
	};
	const transcriptionDeps: TranscriptionDependencies = {
		ai: deps.ai,
		clock: deps.clock,
		newId: deps.newId,
		repositories: {
			consultations: repositories.consultations,
			recordings: repositories.recordings,
			chunks: repositories.chunks,
			passages: repositories.passages,
			masks: repositories.masks,
			summaries: repositories.summaries,
			objects: repositories.objects,
			aiUsage: repositories.aiUsage,
			referenceDocuments: deps.consultation.referenceDocuments,
		},
	};

	async function gate(
		current: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
		consultationId: string,
		reachable: PermissionKey[],
	) {
		let reachableAllowed = false;
		for (const permission of reachable)
			if (await auth.permitted(current, permission)) reachableAllowed = true;
		if (!reachableAllowed) return { status: 403 as const };
		const consultation = await repositories.consultations.findById(
			current.tenant.id,
			consultationId,
		);
		if (consultation === null || consultation.purgedAt !== null)
			return { status: 404 as const };
		let visible = consultation.assigneeUserId === current.user.id;
		for (const permission of reachable)
			if (
				!visible &&
				(await auth.permittedForOrganization(
					current,
					permission,
					consultation.organizationId,
				))
			)
				visible = true;
		if (!visible) return { status: 404 as const };
		return {
			status: 200 as const,
			consultation,
			actor: {
				userId: current.user.id,
				canRecord: await auth.permitted(current, "recordConsultation"),
				canReview: await auth.permittedForOrganization(
					current,
					"reviewConsultation",
					consultation.organizationId,
				),
			},
		};
	}

	function respond<T>(
		context: Context,
		result: ConsultationReviewResult<T>,
		successStatus: 200 | 201 = 200,
	) {
		if (result.ok) return context.json(result.value, successStatus);
		const failure = result.failure;
		const status = FAILURE_HTTP_STATUS[failure.status];
		if (failure.status === "confirmationIncomplete")
			return context.json(
				{ error: { code: failure.status, unresolved: failure.unresolved } },
				status,
			);
		return errorResponse(context, failure.status, status);
	}

	function parseSpeaker(
		value: unknown,
	): { ok: true; speaker: SpeakerRef | null } | { ok: false } {
		if (value === null) return { ok: true, speaker: null };
		if (typeof value !== "object" || value === null) return { ok: false };
		const record = value as Record<string, unknown>;
		if (
			record.kind === "participant" &&
			typeof record.participantId === "string"
		)
			return {
				ok: true,
				speaker: { kind: "participant", participantId: record.participantId },
			};
		if (record.kind === "staff" && typeof record.userId === "string")
			return { ok: true, speaker: { kind: "staff", userId: record.userId } };
		return { ok: false };
	}

	app.put("/consultations/:consultationId/status", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const body = await readJson(context);
		const target = STATUS_TARGETS.find(
			(candidate) => candidate === body.target,
		);
		if (target === undefined)
			return errorResponse(context, "invalidRequest", 400);
		const checked = await gate(current, context.req.param("consultationId"), [
			"recordConsultation",
			"reviewConsultation",
		]);
		if (checked.status !== 200)
			return errorResponse(
				context,
				checked.status === 403 ? "forbidden" : "notFound",
				checked.status,
			);
		const result = await changeConsultationStatus(statusDeps, {
			consultation: checked.consultation,
			target,
			actor: checked.actor,
		});
		return respond(context, result);
	});

	app.post(
		"/consultations/:consultationId/transcription-steps",
		async (context) => {
			const current = await auth.requireAuth(context);
			if (!current) return errorResponse(context, "invalidCredentials", 401);
			const checked = await gate(current, context.req.param("consultationId"), [
				"recordConsultation",
				"reviewConsultation",
			]);
			if (checked.status !== 200)
				return errorResponse(
					context,
					checked.status === 403 ? "forbidden" : "notFound",
					checked.status,
				);
			const outcome = await runConsultationTranscriptionSteps(
				transcriptionDeps,
				{
					tenantId: current.tenant.id,
					consultationId: checked.consultation.id,
				},
			);
			if (outcome.outcome === "notFound")
				return errorResponse(context, "notFound", 404);
			if (outcome.outcome === "stateConflict")
				return errorResponse(context, "stateConflict", 409);
			if (outcome.outcome === "unchanged")
				return context.json({
					status: outcome.status,
					processedChunks: 0,
					remainingChunks: 0,
					passageCount: await repositories.passages.maxSequence(
						checked.consultation.id,
					),
					failureCode: null,
					aiError: false,
					aiDailyLimit: false,
				});
			return context.json({
				status: outcome.status,
				processedChunks: outcome.processedChunks,
				remainingChunks: outcome.remainingChunks,
				passageCount: outcome.passageCount,
				failureCode: outcome.failureCode,
				aiError: outcome.aiError,
				aiDailyLimit: outcome.aiDailyLimit,
			});
		},
	);

	app.get("/consultations/:consultationId/passages", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const limit = Number(context.req.query("limit") ?? "100");
		const offset = Number(context.req.query("offset") ?? "0");
		if (
			!Number.isInteger(limit) ||
			limit < 1 ||
			limit > 200 ||
			!Number.isInteger(offset) ||
			offset < 0
		)
			return errorResponse(context, "invalidRequest", 400);
		const checked = await gate(current, context.req.param("consultationId"), [
			"recordConsultation",
			"reviewConsultation",
		]);
		if (checked.status !== 200)
			return errorResponse(
				context,
				checked.status === 403 ? "forbidden" : "notFound",
				checked.status,
			);
		const page = await listConsultationPassages(passageDeps, {
			consultation: checked.consultation,
			reviewer: checked.actor.canReview,
			limit,
			offset,
		});
		return context.json(page);
	});

	app.put(
		"/consultations/:consultationId/passages/:passageId/addressee",
		async (context) => {
			const current = await auth.requireAuth(context);
			if (!current) return errorResponse(context, "invalidCredentials", 401);
			const body = await readJson(context);
			if (
				body.addresseeParticipantId !== undefined &&
				body.addresseeParticipantId !== null &&
				typeof body.addresseeParticipantId !== "string"
			)
				return errorResponse(context, "invalidRequest", 400);
			if (
				body.addresseeUserId !== null &&
				typeof body.addresseeUserId !== "string"
			)
				return errorResponse(context, "invalidRequest", 400);
			const checked = await gate(current, context.req.param("consultationId"), [
				"reviewConsultation",
			]);
			if (checked.status !== 200)
				return errorResponse(
					context,
					checked.status === 403 ? "forbidden" : "notFound",
					checked.status,
				);
			if (typeof body.addresseeUserId === "string") {
				const user = await deps.users.findById(body.addresseeUserId);
				if (user && user.tenantId === current.tenant.id) {
					const visible =
						user.organizationId === null
							? await auth.permittedWholeTenant(current, "reviewConsultation")
							: await auth.permittedForOrganization(
									current,
									"reviewConsultation",
									user.organizationId,
								);
					if (!visible) return errorResponse(context, "invalidReference", 422);
				}
			}
			return respond(
				context,
				await assignPassageAddressee(passageDeps, {
					consultation: checked.consultation,
					passageId: context.req.param("passageId"),
					addresseeUserId: body.addresseeUserId,
					addresseeParticipantId: body.addresseeParticipantId as
						| string
						| null
						| undefined,
				}),
			);
		},
	);

	app.put(
		"/consultations/:consultationId/passages/:passageId/speaker",
		async (context) => {
			const current = await auth.requireAuth(context);
			if (!current) return errorResponse(context, "invalidCredentials", 401);
			const body = await readJson(context);
			const parsed = parseSpeaker(body.speaker);
			if (!parsed.ok) return errorResponse(context, "invalidRequest", 400);
			const checked = await gate(current, context.req.param("consultationId"), [
				"reviewConsultation",
			]);
			if (checked.status !== 200)
				return errorResponse(
					context,
					checked.status === 403 ? "forbidden" : "notFound",
					checked.status,
				);
			const result = await assignPassageSpeaker(passageDeps, {
				consultation: checked.consultation,
				passageId: context.req.param("passageId"),
				speaker: parsed.speaker,
			});
			return respond(context, result);
		},
	);

	app.put(
		"/consultations/:consultationId/passages/:passageId/text",
		async (context) => {
			const current = await auth.requireAuth(context);
			if (!current) return errorResponse(context, "invalidCredentials", 401);
			const body = await readJson(context);
			if (typeof body.text !== "string")
				return errorResponse(context, "invalidRequest", 400);
			const text = body.text.trim();
			if (text.length === 0 || text.length > 1000)
				return errorResponse(context, "invalidRequest", 400);
			const checked = await gate(current, context.req.param("consultationId"), [
				"reviewConsultation",
			]);
			if (checked.status !== 200)
				return errorResponse(
					context,
					checked.status === 403 ? "forbidden" : "notFound",
					checked.status,
				);
			const result = await savePassageText(passageTextDeps, {
				consultation: checked.consultation,
				passageId: context.req.param("passageId"),
				text,
			});
			return respond(context, result);
		},
	);

	app.put(
		"/consultations/:consultationId/passages/:passageId/expert-note",
		async (context) => {
			const current = await auth.requireAuth(context);
			if (!current) return errorResponse(context, "invalidCredentials", 401);
			const body = await readJson(context);
			if (body.note !== null && typeof body.note !== "string")
				return errorResponse(context, "invalidRequest", 400);
			const checked = await gate(current, context.req.param("consultationId"), [
				"reviewConsultation",
			]);
			if (checked.status !== 200)
				return errorResponse(
					context,
					checked.status === 403 ? "forbidden" : "notFound",
					checked.status,
				);
			const result = await saveExpertNote(passageDeps, {
				consultation: checked.consultation,
				passageId: context.req.param("passageId"),
				note: body.note,
			});
			return respond(context, result);
		},
	);

	app.get("/consultations/:consultationId/masks", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const checked = await gate(current, context.req.param("consultationId"), [
			"reviewConsultation",
		]);
		if (checked.status !== 200)
			return errorResponse(
				context,
				checked.status === 403 ? "forbidden" : "notFound",
				checked.status,
			);
		return context.json({
			items: await listConsultationMasks(maskDeps, checked.consultation),
		});
	});

	app.put(
		"/consultations/:consultationId/masks/:maskId/decision",
		async (context) => {
			const current = await auth.requireAuth(context);
			if (!current) return errorResponse(context, "invalidCredentials", 401);
			const body = await readJson(context);
			const decision = MASK_DECISIONS.find(
				(candidate) => candidate === body.decision,
			);
			if (decision === undefined)
				return errorResponse(context, "invalidRequest", 400);
			const checked = await gate(current, context.req.param("consultationId"), [
				"reviewConsultation",
			]);
			if (checked.status !== 200)
				return errorResponse(
					context,
					checked.status === 403 ? "forbidden" : "notFound",
					checked.status,
				);
			const result = await decideConsultationMask(maskDeps, {
				consultation: checked.consultation,
				maskId: context.req.param("maskId"),
				decision,
			});
			return respond(context, result);
		},
	);

	app.post(
		"/consultations/:consultationId/passages/:passageId/masks",
		async (context) => {
			const current = await auth.requireAuth(context);
			if (!current) return errorResponse(context, "invalidCredentials", 401);
			const body = await readJson(context);
			const kind = MASK_KINDS.find((candidate) => candidate === body.kind);
			if (
				kind === undefined ||
				typeof body.startChar !== "number" ||
				typeof body.endChar !== "number"
			)
				return errorResponse(context, "invalidRequest", 400);
			const checked = await gate(current, context.req.param("consultationId"), [
				"reviewConsultation",
			]);
			if (checked.status !== 200)
				return errorResponse(
					context,
					checked.status === 403 ? "forbidden" : "notFound",
					checked.status,
				);
			const result = await addManualMask(maskDeps, {
				consultation: checked.consultation,
				passageId: context.req.param("passageId"),
				startChar: body.startChar,
				endChar: body.endChar,
				kind,
			});
			return respond(context, result, 201);
		},
	);

	app.get("/consultations/:consultationId/summary", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const checked = await gate(current, context.req.param("consultationId"), [
			"recordConsultation",
			"reviewConsultation",
		]);
		if (checked.status !== 200)
			return errorResponse(
				context,
				checked.status === 403 ? "forbidden" : "notFound",
				checked.status,
			);
		const summary = await repositories.summaries.find(checked.consultation.id);
		if (summary === null) return errorResponse(context, "notFound", 404);
		return context.json(summaryView(summary));
	});

	app.put("/consultations/:consultationId/summary", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const body = await readJson(context);
		const fieldNames = [
			"desireText",
			"decisionText",
			"decisionReasonText",
			"nextActionText",
		] as const;
		if (!fieldNames.every((name) => typeof body[name] === "string"))
			return errorResponse(context, "invalidRequest", 400);
		const fields: SummaryFields = {
			desireText: String(body.desireText),
			decisionText: String(body.decisionText),
			decisionReasonText: String(body.decisionReasonText),
			nextActionText: String(body.nextActionText),
		};
		const checked = await gate(current, context.req.param("consultationId"), [
			"reviewConsultation",
		]);
		if (checked.status !== 200)
			return errorResponse(
				context,
				checked.status === 403 ? "forbidden" : "notFound",
				checked.status,
			);
		const result = await saveConsultationSummary(summaryDeps, {
			consultation: checked.consultation,
			fields,
			updatedByUserId: current.user.id,
		});
		if (!result.ok) return respond(context, result);
		return context.json(summaryView(result.value));
	});

	return app;
}

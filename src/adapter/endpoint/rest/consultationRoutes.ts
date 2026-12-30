import { Hono } from "hono";
import type { Context } from "hono";
import {
	canRecordInOrganization,
	canViewConsultation,
	canViewReferenceDocument,
	type OrganizationViewScope,
} from "../../../domain/consultation/consultationVisibility";
import type { Consultation } from "../../../domain/consultation/types";
import type { ConsultationManagementRepositories } from "../../../domain/usecase/consultationManagementPorts";
import {
	ConsultationList,
	isConsultationRetained,
	type ConsultationListTab,
} from "../../../domain/usecase/consultationList";
import {
	ConsultationCreate,
	parseConsultationCreateRequest,
} from "../../../domain/usecase/consultationCreate";
import {
	ConsultationConsentDecide,
	ConsultationParticipantRemove,
} from "../../../domain/usecase/consultationConsent";
import { ConsultationDetailOf } from "../../../domain/usecase/consultationDetail";
import { createAuth, errorResponse, readJson } from "./auth";
import {
	loadConsultationViewer,
	listRecordableUsers,
	scopeOfPermissions,
	hasPermission,
	scopeOfPermission,
	type ConsultationViewer,
} from "./consultationViewer";
import type { KnowledgeDeps } from "./restTypes";
import type { PermissionKey } from "../../../domain/entity/Permission";
import type { User } from "../../../domain/entity/User";
import type { Tenant } from "../../../domain/entity/Tenant";

export type ConsultationRouteDeps = {
	consultation: ConsultationManagementRepositories;
	newId: () => string;
};

const DOCUMENT_PERMISSIONS: PermissionKey[] = [
	"recordConsultation",
	"reviewConsultation",
	"askQuestion",
	"manageReferenceDocuments",
];

type Current = { user: User; tenant: Tenant };

export function createConsultationRoutes(
	deps: KnowledgeDeps & ConsultationRouteDeps,
) {
	const routes = new Hono();
	const auth = createAuth(deps);

	async function authorize(
		context: Context,
		permissions: PermissionKey[],
	): Promise<{ current: Current; viewer: ConsultationViewer } | Response> {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const viewer = await loadConsultationViewer(deps, {
			user: current.user,
			tenantId: current.tenant.id,
		});
		if (!permissions.some((permission) => hasPermission(viewer, permission)))
			return errorResponse(context, "forbidden", 403);
		return { current, viewer };
	}

	async function visibleConsultation(
		current: Current,
		consultationId: string,
		scope: OrganizationViewScope,
		nowIso: string,
	): Promise<Consultation | null> {
		const consultation = await deps.consultation.consultations.findById(
			current.tenant.id,
			consultationId,
		);
		if (!consultation) return null;
		if (!isConsultationRetained(consultation, nowIso)) return null;
		if (!canViewConsultation(consultation, { userId: current.user.id }, scope))
			return null;
		return consultation;
	}

	routes.get("/consultation-options", async (context) => {
		const result = await authorize(context, ["recordConsultation"]);
		if (result instanceof Response) return result;
		const { current, viewer } = result;
		const recordScope = scopeOfPermission(viewer, "recordConsultation");
		const documentScope = mergedDocumentScope(viewer);
		const recordableUsers = await listRecordableUsers(deps, current.tenant.id);
		const assignees = [];
		for (const user of recordableUsers) {
			const organization = viewer.organizations.find(
				(row) => row.id === user.organizationId,
			);
			assignees.push({
				id: user.id,
				name: user.name,
				organization: {
					id: user.organizationId ?? "",
					name: organization?.name ?? "",
				},
			});
		}
		const organizations = viewer.organizations
			.filter((organization) =>
				canRecordInOrganization({
					scope: recordScope,
					organizationId: organization.id,
					ownOrganizationId: viewer.ownOrganizationId,
				}),
			)
			.map((organization) => ({
				id: organization.id,
				name: organization.name,
			}));
		const documents = (
			await deps.consultation.referenceDocuments.listByTenant(current.tenant.id)
		)
			.filter((document) =>
				canViewReferenceDocument(document, documentScope, viewer.organizations),
			)
			.map((document) => ({ id: document.id, name: document.name }));
		return context.json({
			assignees,
			organizations,
			referenceDocuments: documents,
		});
	});

	routes.get("/consultations", async (context) => {
		const result = await authorize(context, [
			"recordConsultation",
			"reviewConsultation",
		]);
		if (result instanceof Response) return result;
		const { current, viewer } = result;
		const tab = context.req.query("tab") ?? "all";
		if (!["all", "awaitingReview", "confirmed"].includes(tab))
			return errorResponse(context, "invalidRequest", 400);
		const query = context.req.query("q") ?? "";
		if (query.length > 100)
			return errorResponse(context, "invalidRequest", 400);
		const limit = parseIntegerQuery(context.req.query("limit"), 20);
		const offset = parseIntegerQuery(context.req.query("offset"), 0);
		if (
			limit === null ||
			limit < 1 ||
			limit > 100 ||
			offset === null ||
			offset < 0
		)
			return errorResponse(context, "invalidRequest", 400);
		const rows = await deps.consultation.consultations.listRowsByTenant(
			current.tenant.id,
		);
		return context.json(
			ConsultationList({
				rows,
				viewer: { userId: current.user.id },
				scope: scopeOfPermissions(viewer, [
					"recordConsultation",
					"reviewConsultation",
				]),
				nowIso: deps.clock.nowIso(),
				tab: tab as ConsultationListTab,
				query,
				limit,
				offset,
			}),
		);
	});

	routes.post("/consultations", async (context) => {
		const result = await authorize(context, ["recordConsultation"]);
		if (result instanceof Response) return result;
		const { current, viewer } = result;
		const parsed = parseConsultationCreateRequest(await readJson(context));
		if (!parsed.ok) return errorResponse(context, parsed.reason, 400);
		const { request } = parsed;
		const recordScope = scopeOfPermission(viewer, "recordConsultation");
		if (
			!canRecordInOrganization({
				scope: recordScope,
				organizationId: request.organizationId,
				ownOrganizationId: viewer.ownOrganizationId,
			})
		)
			return errorResponse(context, "notFound", 404);

		const assigneeUser = await deps.users.findById(request.assigneeUserId);
		const assignee =
			assigneeUser && assigneeUser.tenantId === current.tenant.id
				? {
						id: assigneeUser.id,
						canRecord: await canUserRecord(assigneeUser),
					}
				: null;
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		const documentScope = mergedDocumentScope(viewer);
		const visibleReferenceDocumentIds: string[] = [];
		for (const documentId of request.referenceDocumentIds) {
			const document = await deps.consultation.referenceDocuments.findById(
				current.tenant.id,
				documentId,
			);
			if (
				document &&
				canViewReferenceDocument(document, documentScope, organizations)
			)
				visibleReferenceDocumentIds.push(documentId);
		}
		const created = await ConsultationCreate(deps.consultation, {
			tenantId: current.tenant.id,
			actorUserId: current.user.id,
			nowIso: deps.clock.nowIso(),
			retentionDays: await retentionDaysOf(current.tenant.id),
			request,
			newConsultationId: deps.newId(),
			newParticipantId: deps.newId,
			assignee,
			organizationExists: organizations.some(
				(organization) => organization.id === request.organizationId,
			),
			visibleReferenceDocumentIds,
		});
		if (!created.ok) return errorResponse(context, created.reason, 404);
		const detail = await consultationDetailFor(created.consultation, viewer);
		return context.json(detail, 201);
	});

	routes.get("/consultations/:consultationId", async (context) => {
		const result = await authorize(context, [
			"recordConsultation",
			"reviewConsultation",
		]);
		if (result instanceof Response) return result;
		const { current, viewer } = result;
		const scope = scopeOfPermissions(viewer, [
			"recordConsultation",
			"reviewConsultation",
		]);
		const consultation = await visibleConsultation(
			current,
			context.req.param("consultationId"),
			scope,
			deps.clock.nowIso(),
		);
		if (!consultation) return errorResponse(context, "notFound", 404);
		return context.json(await consultationDetailFor(consultation, viewer));
	});

	routes.put(
		"/consultations/:consultationId/participants/:participantId/consent",
		async (context) => {
			const result = await authorize(context, ["recordConsultation"]);
			if (result instanceof Response) return result;
			const { current, viewer } = result;
			const body = await readJson(context);
			const decision = body.decision;
			const privacyNoticeVersionId = body.privacyNoticeVersionId;
			if (
				(decision !== "granted" && decision !== "declined") ||
				typeof privacyNoticeVersionId !== "string"
			)
				return errorResponse(context, "invalidRequest", 400);
			const consultation = await visibleConsultation(
				current,
				context.req.param("consultationId"),
				scopeOfPermission(viewer, "recordConsultation"),
				deps.clock.nowIso(),
			);
			if (!consultation) return errorResponse(context, "notFound", 404);
			const decided = await ConsultationConsentDecide(deps.consultation, {
				consultation,
				participantId: context.req.param("participantId"),
				decision,
				privacyNoticeVersionId,
				actorUserId: current.user.id,
				nowIso: deps.clock.nowIso(),
			});
			if (!decided.ok) {
				const status = decided.reason === "notFound" ? 404 : 409;
				return errorResponse(context, decided.reason, status);
			}
			return context.json({
				participantId: decided.consent.participantId,
				decision: decided.consent.decision,
				decidedAt: decided.consent.decidedAt,
			});
		},
	);

	routes.delete(
		"/consultations/:consultationId/participants/:participantId",
		async (context) => {
			const result = await authorize(context, ["recordConsultation"]);
			if (result instanceof Response) return result;
			const { current, viewer } = result;
			const consultation = await visibleConsultation(
				current,
				context.req.param("consultationId"),
				scopeOfPermission(viewer, "recordConsultation"),
				deps.clock.nowIso(),
			);
			if (!consultation) return errorResponse(context, "notFound", 404);
			const removed = await ConsultationParticipantRemove(deps.consultation, {
				consultation,
				participantId: context.req.param("participantId"),
			});
			if (!removed.ok) return errorResponse(context, removed.reason, 409);
			return context.body(null, 204);
		},
	);

	routes.get("/privacy-notice", async (context) => {
		const result = await authorize(context, ["recordConsultation"]);
		if (result instanceof Response) return result;
		const latest = await deps.consultation.privacyNotices.findLatest(
			result.current.tenant.id,
		);
		if (!latest) return errorResponse(context, "notFound", 404);
		return context.json({
			id: latest.id,
			version: latest.version,
			items: latest.items,
		});
	});

	async function canUserRecord(user: User): Promise<boolean> {
		const viewer = await loadConsultationViewer(deps, {
			user,
			tenantId: user.tenantId,
		});
		return hasPermission(viewer, "recordConsultation");
	}

	async function retentionDaysOf(tenantId: string): Promise<number> {
		const tenant = await deps.consultation.tenants.findById(tenantId);
		if (!tenant) throw new Error(`tenantNotFound: ${tenantId}`);
		return tenant.consultationRetentionDays;
	}

	function mergedDocumentScope(
		viewer: ConsultationViewer,
	): OrganizationViewScope {
		return scopeOfPermissions(viewer, DOCUMENT_PERMISSIONS);
	}

	async function consultationDetailFor(
		consultation: Consultation,
		viewer: ConsultationViewer,
	) {
		const documentScope = mergedDocumentScope(viewer);
		const assignee = await deps.users.findById(consultation.assigneeUserId);
		const organization = viewer.organizations.find(
			(candidate) => candidate.id === consultation.organizationId,
		);
		const documents =
			await deps.consultation.referenceDocuments.listByConsultation(
				consultation.id,
			);
		return ConsultationDetailOf({
			consultation,
			assigneeName: assignee?.name ?? "",
			organizationName: organization?.name ?? "",
			referenceDocuments: documents.filter((document) =>
				canViewReferenceDocument(document, documentScope, viewer.organizations),
			),
			participants: await deps.consultation.participants.listByConsultation(
				consultation.id,
			),
			consents: await deps.consultation.consents.listByConsultation(
				consultation.id,
			),
			recording: await deps.consultation.recordings.findActive(consultation.id),
			summary: await deps.consultation.summaries.find(consultation.id),
			passageCounts: await deps.consultation.consultations.countPassages(
				consultation.id,
			),
			capabilities: {
				canRecord: hasPermission(viewer, "recordConsultation"),
				canReview: hasPermission(viewer, "reviewConsultation"),
			},
		});
	}

	return routes;
}

function parseIntegerQuery(
	value: string | undefined,
	fallback: number,
): number | null {
	if (value === undefined) return fallback;
	if (!/^-?\d+$/.test(value)) return null;
	return Number(value);
}

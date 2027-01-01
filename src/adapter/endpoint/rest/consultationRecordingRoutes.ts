import { Hono, type Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { PermissionKey } from "../../../domain/entity/Permission";
import type {
	ConsultationRecording,
	RecordingSource,
} from "../../../domain/consultation/types";
import {
	finishConsultationRecording,
	type RecordingFinishResult,
} from "../../../domain/usecase/consultationRecordingFinish";
import {
	saveConsultationAudioChunk,
	type AudioChunkSaveResult,
} from "../../../domain/usecase/consultationRecordingAudioChunkSave";
import {
	saveConsultationScreenCapture,
	type ScreenCaptureSaveResult,
} from "../../../domain/usecase/consultationRecordingScreenCaptureSave";
import {
	startConsultationRecording,
	type RecordingStartResult,
} from "../../../domain/usecase/consultationRecordingStart";
import {
	readConsultationAudioChunk,
	listConsultationScreenCaptures,
	readConsultationScreenCapture,
	type MediaReadResult,
} from "../../../domain/usecase/consultationRecordingMediaRead";
import type {
	ConsultationRecordingCaller,
	ConsultationRecordingPorts,
} from "../../../domain/usecase/consultationRecordingPorts";
import {
	addTenantRecordingSecondsOnce,
	checkTenantAudioChunkAdmission,
	checkTenantRecordingAdmission,
	type TenantMonthlyUsageCheck,
	type TenantMonthlyUsageGate,
} from "../../../domain/usecase/tenantMonthlyUsageLimit";
import { createAuth, errorResponse, readJson } from "./auth";
import { byteRangeOf } from "./byteRange";
import type { KnowledgeDeps } from "./restTypes";

export type ConsultationRecordingDeps = KnowledgeDeps & {
	consultationRepositories: ConsultationRecordingPorts;
	tenantUsage?: TenantMonthlyUsageGate;
};

const monthlyLimitResponse = (
	context: Context,
	check: Extract<TenantMonthlyUsageCheck, { status: "limitReached" }>,
) =>
	context.json(
		{
			error: {
				code: "monthlyUsageLimitReached",
				limitKind: check.limitKind,
				resetAtIso: check.resetAtIso,
			},
		},
		403,
	);

type Current = NonNullable<
	Awaited<ReturnType<ReturnType<typeof createAuth>["authenticate"]>>
>;

const UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL_PATTERN = /^\d{1,9}$/;

const RECORDING_SOURCES: readonly RecordingSource[] = ["live", "upload"];

const paramOf = (context: Context, name: string): string =>
	context.req.param(name) ?? "";

const isIsoTime = (value: unknown): value is string =>
	typeof value === "string" && !Number.isNaN(Date.parse(value));

async function sha256Hex(bytes: Uint8Array): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

function recordingBody(recording: ConsultationRecording) {
	return {
		recordingId: recording.id,
		source: recording.source,
		status: recording.status,
		microphone: recording.microphone,
		captureSource: recording.captureSource,
		startedAt: recording.startedAt,
	};
}

const FAILURE_RESPONSES: Record<
	string,
	{ status: ContentfulStatusCode; code: string }
> = {
	notFound: { status: 404, code: "notFound" },
	stateConflict: { status: 409, code: "stateConflict" },
	consentIncomplete: { status: 409, code: "consentIncomplete" },
	invalidRequest: { status: 400, code: "invalidRequest" },
	unsupportedSource: { status: 422, code: "invalidRequest" },
	payloadTooLarge: { status: 413, code: "payloadTooLarge" },
	checksumMismatch: { status: 400, code: "checksumMismatch" },
	invalidAudio: { status: 422, code: "invalidAudio" },
	chunkConflict: { status: 409, code: "chunkConflict" },
	captureOffsetConflict: { status: 409, code: "captureOffsetConflict" },
	invalidChunkSequence: { status: 409, code: "invalidChunkSequence" },
};

function failure(context: Context, status: string) {
	const mapped = FAILURE_RESPONSES[status] ?? { status: 400, code: status };
	return errorResponse(context, mapped.code, mapped.status);
}

export function createConsultationRecordingRoutes(
	deps: ConsultationRecordingDeps,
) {
	const app = new Hono();
	const auth = createAuth(deps);
	const ports = deps.consultationRepositories;

	async function permittedAny(current: Current, permissions: PermissionKey[]) {
		for (const permission of permissions)
			if (await auth.permitted(current, permission)) return true;
		return false;
	}

	function callerFor(
		current: Current,
		permissions: PermissionKey[],
	): ConsultationRecordingCaller {
		return {
			tenantId: current.tenant.id,
			userId: current.user.id,
			canSeeOrganization: async (organizationId) => {
				for (const permission of permissions)
					if (
						await auth.permittedForOrganization(
							current,
							permission,
							organizationId,
						)
					)
						return true;
				return false;
			},
		};
	}

	async function guard(
		context: Context,
		permissions: PermissionKey[],
	): Promise<
		{ current: Current; response: null } | { current: null; response: Response }
	> {
		const current = await auth.authenticate(context);
		if (!current)
			return {
				current: null,
				response: errorResponse(context, "invalidCredentials", 401),
			};
		if (!(await permittedAny(current, permissions))) {
			const inTenant =
				(await ports.consultations.findById(
					current.tenant.id,
					paramOf(context, "consultationId"),
				)) !== null;
			return {
				current: null,
				response: inTenant
					? errorResponse(context, "forbidden", 403)
					: errorResponse(context, "notFound", 404),
			};
		}
		return { current, response: null };
	}

	const recordingIdOf = (context: Context) => {
		const recordingId = paramOf(context, "recordingId");
		return UUID_PATTERN.test(recordingId) ? recordingId : null;
	};

	const sequenceOf = (raw: string | undefined): number | null =>
		raw !== undefined && DECIMAL_PATTERN.test(raw) ? Number(raw) : null;

	app.put(
		"/consultations/:consultationId/recordings/:recordingId",
		async (context) => {
			const guarded = await guard(context, ["recordConsultation"]);
			if (!guarded.current) return guarded.response;
			const recordingId = recordingIdOf(context);
			const body = await readJson(context);
			const source = body.source;
			if (
				recordingId === null ||
				typeof source !== "string" ||
				!RECORDING_SOURCES.includes(source as RecordingSource)
			)
				return errorResponse(context, "invalidRequest", 400);
			if (source === "live" && !isIsoTime(body.startedAt))
				return errorResponse(context, "invalidRequest", 400);
			const consultationId = paramOf(context, "consultationId");
			if (deps.tenantUsage) {
				const existing = await ports.recordings.findById(
					consultationId,
					recordingId,
				);
				const check = existing
					? null
					: await checkTenantRecordingAdmission(deps.tenantUsage, {
							tenantId: guarded.current.tenant.id,
							nowIso: deps.clock.nowIso(),
						});
				if (check?.counted && check.status === "limitReached")
					return monthlyLimitResponse(context, check);
			}
			const result: RecordingStartResult = await startConsultationRecording(
				ports,
				deps.clock,
				callerFor(guarded.current, ["recordConsultation"]),
				{
					consultationId: paramOf(context, "consultationId"),
					recordingId,
					source: source as RecordingSource,
					startedAtIso: source === "live" ? (body.startedAt as string) : null,
				},
			);
			if (result.status === "created")
				return context.json(recordingBody(result.recording), 201);
			if (result.status === "existing")
				return context.json(recordingBody(result.recording), 200);
			return failure(context, result.status);
		},
	);

	app.put(
		"/consultations/:consultationId/recordings/:recordingId/audio-chunks/:sequence",
		async (context) => {
			const guarded = await guard(context, ["recordConsultation"]);
			if (!guarded.current) return guarded.response;
			const recordingId = recordingIdOf(context);
			const sequence = sequenceOf(paramOf(context, "sequence"));
			const declaredSha256 = context.req.header("x-chunk-sha256");
			if (
				recordingId === null ||
				sequence === null ||
				declaredSha256 === undefined
			)
				return errorResponse(context, "invalidRequest", 400);
			if (deps.tenantUsage) {
				const hasAudio =
					(await ports.chunks.listByRecording(recordingId)).length > 0;
				const check = await checkTenantAudioChunkAdmission(deps.tenantUsage, {
					tenantId: guarded.current.tenant.id,
					nowIso: deps.clock.nowIso(),
					recordingHasAudio: hasAudio,
				});
				if (check.counted && check.status === "limitReached")
					return monthlyLimitResponse(context, check);
			}
			const bytes = new Uint8Array(await context.req.arrayBuffer());
			const result: AudioChunkSaveResult = await saveConsultationAudioChunk(
				ports,
				deps.clock,
				callerFor(guarded.current, ["recordConsultation"]),
				{
					consultationId: paramOf(context, "consultationId"),
					recordingId,
					sequence,
					bytes,
					declaredSha256: declaredSha256.toLowerCase(),
					bodySha256: await sha256Hex(bytes),
				},
			);
			if (result.status === "created")
				return context.json(
					{ sequence: result.sequence, byteSize: result.byteSize },
					201,
				);
			if (result.status === "unchanged")
				return context.json(
					{ sequence: result.sequence, byteSize: result.byteSize },
					200,
				);
			return failure(context, result.status);
		},
	);

	app.put(
		"/consultations/:consultationId/recordings/:recordingId/screen-captures/:sequence",
		async (context) => {
			const guarded = await guard(context, ["recordConsultation"]);
			if (!guarded.current) return guarded.response;
			const recordingId = recordingIdOf(context);
			const sequence = sequenceOf(paramOf(context, "sequence"));
			const offsetRaw = context.req.header("x-offset-ms");
			const offsetMs =
				offsetRaw !== undefined && DECIMAL_PATTERN.test(offsetRaw)
					? Number(offsetRaw)
					: null;
			const contentType = context.req.header("content-type") ?? "";
			if (
				recordingId === null ||
				sequence === null ||
				offsetMs === null ||
				!contentType.startsWith("image/jpeg")
			)
				return errorResponse(context, "invalidRequest", 400);
			const bytes = new Uint8Array(await context.req.arrayBuffer());
			const result: ScreenCaptureSaveResult =
				await saveConsultationScreenCapture(
					ports,
					deps.clock,
					callerFor(guarded.current, ["recordConsultation"]),
					{
						consultationId: paramOf(context, "consultationId"),
						recordingId,
						sequence,
						offsetMs,
						bytes,
					},
				);
			if (result.status === "created")
				return context.json(
					{ sequence: result.sequence, offsetMs: result.offsetMs },
					201,
				);
			if (result.status === "unchanged")
				return context.json(
					{ sequence: result.sequence, offsetMs: result.offsetMs },
					200,
				);
			return failure(context, result.status);
		},
	);

	app.post(
		"/consultations/:consultationId/recordings/:recordingId/finish",
		async (context) => {
			const guarded = await guard(context, ["recordConsultation"]);
			if (!guarded.current) return guarded.response;
			const recordingId = recordingIdOf(context);
			const body = await readJson(context);
			if (
				recordingId === null ||
				(body.endedAt !== undefined && !isIsoTime(body.endedAt))
			)
				return errorResponse(context, "invalidRequest", 400);
			const result: RecordingFinishResult = await finishConsultationRecording(
				ports,
				deps.clock,
				callerFor(guarded.current, ["recordConsultation"]),
				{
					consultationId: paramOf(context, "consultationId"),
					recordingId,
					endedAtIso: isIsoTime(body.endedAt) ? body.endedAt : null,
				},
			);
			if (result.status === "transcribing") {
				if (deps.tenantUsage)
					await addTenantRecordingSecondsOnce(deps.tenantUsage, {
						tenantId: guarded.current.tenant.id,
						nowIso: deps.clock.nowIso(),
						recordingId,
						recordingSeconds: Math.ceil(result.durationMs / 1000),
					});
				return context.json(
					{
						status: result.status,
						chunkCount: result.chunkCount,
						durationMs: result.durationMs,
					},
					200,
				);
			}
			if (result.status === "sequenceGap")
				return context.json(
					{
						error: {
							code: "sequenceGap",
							missingSequences: result.missingSequences,
						},
					},
					409,
				);
			return failure(context, result.status);
		},
	);

	app.get(
		"/consultations/:consultationId/recordings/:recordingId/audio/:sequence",
		async (context) => {
			const guarded = await guard(context, ["reviewConsultation"]);
			if (!guarded.current) return guarded.response;
			const recordingId = recordingIdOf(context);
			const sequence = sequenceOf(paramOf(context, "sequence"));
			if (recordingId === null || sequence === null)
				return errorResponse(context, "notFound", 404);
			const result: MediaReadResult = await readConsultationAudioChunk(
				ports,
				deps.clock,
				callerFor(guarded.current, ["reviewConsultation"]),
				{
					consultationId: paramOf(context, "consultationId"),
					recordingId,
					sequence,
				},
			);
			if (result.status === "notFound")
				return errorResponse(context, "notFound", 404);
			const bytes = result.bytes as Uint8Array<ArrayBuffer>;
			const range = byteRangeOf(context.req.header("range"), bytes.byteLength);
			if (range.kind === "unsatisfiable")
				return context.body(null, 416, {
					"accept-ranges": "bytes",
					"content-range": `bytes */${bytes.byteLength}`,
				});
			if (range.kind === "whole")
				return context.body(bytes, 200, {
					"accept-ranges": "bytes",
					"content-length": `${bytes.byteLength}`,
					"content-type": "audio/wav",
				});
			return context.body(bytes.slice(range.start, range.end + 1), 206, {
				"accept-ranges": "bytes",
				"content-length": `${range.end - range.start + 1}`,
				"content-range": `bytes ${range.start}-${range.end}/${bytes.byteLength}`,
				"content-type": "audio/wav",
			});
		},
	);

	app.get(
		"/consultations/:consultationId/recordings/:recordingId/screen-captures",
		async (context) => {
			const permissions: PermissionKey[] = [
				"recordConsultation",
				"reviewConsultation",
			];
			const guarded = await guard(context, permissions);
			if (!guarded.current) return guarded.response;
			const recordingId = recordingIdOf(context);
			if (recordingId === null) return errorResponse(context, "notFound", 404);
			const consultationId = paramOf(context, "consultationId");
			const result = await listConsultationScreenCaptures(
				ports,
				deps.clock,
				callerFor(guarded.current, permissions),
				{ consultationId, recordingId },
			);
			if (result.status === "notFound")
				return errorResponse(context, "notFound", 404);
			return context.json({
				items: result.items.map((item) => ({
					sequence: item.sequence,
					offsetMs: item.offsetMs,
					url: `/api/consultations/${encodeURIComponent(consultationId)}/recordings/${encodeURIComponent(recordingId)}/screen-captures/${item.sequence}`,
				})),
			});
		},
	);

	app.get(
		"/consultations/:consultationId/recordings/:recordingId/screen-captures/:sequence",
		async (context) => {
			const permissions: PermissionKey[] = [
				"recordConsultation",
				"reviewConsultation",
			];
			const guarded = await guard(context, permissions);
			if (!guarded.current) return guarded.response;
			const recordingId = recordingIdOf(context);
			const sequence = sequenceOf(paramOf(context, "sequence"));
			if (recordingId === null || sequence === null)
				return errorResponse(context, "notFound", 404);
			const result: MediaReadResult = await readConsultationScreenCapture(
				ports,
				deps.clock,
				callerFor(guarded.current, permissions),
				{
					consultationId: paramOf(context, "consultationId"),
					recordingId,
					sequence,
				},
			);
			if (result.status === "notFound")
				return errorResponse(context, "notFound", 404);
			return context.body(result.bytes as Uint8Array<ArrayBuffer>, 200, {
				"content-type": "image/jpeg",
			});
		},
	);

	return app;
}

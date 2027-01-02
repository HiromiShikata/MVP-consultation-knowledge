import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import type { Organization } from "../../../domain/entity/Organization";
import type { Role } from "../../../domain/entity/Role";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";
import type { UserRoleGrant } from "../../../domain/entity/UserRoleGrant";
import {
	InMemoryInvitationRepository,
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { InMemoryTenantAuditLogRepository } from "../../../domain/usecase/testDoubles";
import {
	RECORDING_NOW,
	emptyRecordingState,
	recordingPortsOf,
	seedConsultationWithParticipants,
	seedRecording,
	validWavBytes,
	type RecordingPortsState,
} from "../../../domain/usecase/consultationRecordingTestDoubles";
import type { UtcMonth } from "../../../domain/entity/TenantMonthlyUsage";
import type { TenantMonthlyUsageGate } from "../../../domain/usecase/tenantMonthlyUsageLimit";
import {
	createConsultationRecordingRoutes,
	type ConsultationRecordingDeps,
} from "./consultationRecordingRoutes";

const tenant: Tenant = {
	id: "tenant-sample-kintai",
	slug: "sample-kintai",
	companyName: "勤怠サービス（見本）",
	industry: null,
	retentionDays: 1095,
	status: "active",
};
const otherTenant: Tenant = {
	id: "tenant-other",
	slug: "other",
	companyName: "別会社",
	industry: null,
	retentionDays: 1095,
	status: "active",
};
const root: Organization = {
	id: "organization-root",
	tenantId: tenant.id,
	name: "本社",
	parentId: null,
};
const care: Organization = {
	id: "organization-care",
	tenantId: tenant.id,
	name: "本社 相談部",
	parentId: root.id,
};
const other: Organization = {
	id: "organization-west",
	tenantId: tenant.id,
	name: "西支店",
	parentId: null,
};

const role = (
	id: string,
	permissions: Role["permissions"],
	viewScope: Role["viewScope"],
): Role => ({
	id,
	tenantId: tenant.id,
	name: id,
	fixed: null,
	permissions,
	viewScope,
});
const recorderRole = role("role-recorder", ["recordConsultation"], {
	kind: "belongingOrganization",
});
const reviewerRole = role(
	"role-reviewer",
	["recordConsultation", "reviewConsultation"],
	{ kind: "belongingOrganization" },
);
const viewerRole = role("role-viewer", ["askQuestion"], {
	kind: "belongingOrganization",
});
const otherTenantRecorderRole: Role = {
	...recorderRole,
	id: "role-other-recorder",
	tenantId: otherTenant.id,
};

const user = (
	id: string,
	organizationId: string,
	tenantId = tenant.id,
): User => ({
	id,
	tenantId,
	name: id,
	email: `${id}@example.com`,
	organizationId,
	status: "active",
	passwordHash: "hash",
});
const recorder = user("user-recorder", care.id);
const reviewer = user("user-reviewer", care.id);
const viewer = user("user-viewer", care.id);
const outsiderTenantUser = user("user-outsider", care.id, otherTenant.id);
const westRecorder = user("user-west", other.id);

const CONSULTATION_ID = "consultation-route";
const RECORDING_ID = "11111111-1111-4111-8111-111111111111";
const SHA_OF_EMPTY =
	"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

async function sha256Hex(bytes: Uint8Array) {
	const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

function setup(
	decisions: ("granted" | "declined" | "pending")[] = ["granted"],
	tenantUsage?: TenantMonthlyUsageGate,
) {
	const state: RecordingPortsState = emptyRecordingState();
	seedConsultationWithParticipants(state, decisions, {
		id: CONSULTATION_ID,
		tenantId: tenant.id,
		organizationId: care.id,
		assigneeUserId: recorder.id,
		status: "registered",
	});
	const users = [recorder, reviewer, viewer, outsiderTenantUser, westRecorder];
	const roles = [
		recorderRole,
		reviewerRole,
		viewerRole,
		otherTenantRecorderRole,
	];
	const grants: UserRoleGrant[] = [
		{ userId: recorder.id, roleId: recorderRole.id },
		{ userId: reviewer.id, roleId: reviewerRole.id },
		{ userId: viewer.id, roleId: viewerRole.id },
		{ userId: outsiderTenantUser.id, roleId: otherTenantRecorderRole.id },
		{ userId: westRecorder.id, roleId: recorderRole.id },
	];
	const sessions = new InMemorySessionRepository();
	for (const row of users)
		void sessions.save({
			tokenHash: `hash:token-${row.id}`,
			userId: row.id,
			tenantId: row.tenantId,
			expiresAtIso: "2030-01-01T00:00:00.000Z",
		});
	const deps: ConsultationRecordingDeps = {
		users: new InMemoryUserRepository(users),
		sessions,
		invitations: new InMemoryInvitationRepository([]),
		organizations: new InMemoryOrganizationRepository([root, care, other]),
		roles: new InMemoryRoleRepository(roles),
		grants: new InMemoryUserRoleGrantRepository(grants),
		tenants: new InMemoryTenantRepository([tenant, otherTenant]),
		auditLogs: new InMemoryTenantAuditLogRepository(),
		clock: { nowIso: () => RECORDING_NOW },
		newSessionToken: () => "unused",
		newInvitationToken: () => "unused",
		hashToken: async (value: string) => `hash:${value}`,
		hashPassword: async (value: string) => `password:${value}`,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `password:${value}`,
		consultationRepositories: recordingPortsOf(state),
		tenantUsage,
	};
	const app = new Hono().route("/api", createConsultationRecordingRoutes(deps));
	const call = (actor: User | null, path: string, init: RequestInit = {}) =>
		app.request(`/api${path}`, {
			...init,
			headers: {
				...(init.headers as Record<string, string> | undefined),
				...(actor ? { cookie: `knowledge_session=token-${actor.id}` } : {}),
			},
		});
	return { state, call };
}

const recordingPath = `/consultations/${CONSULTATION_ID}/recordings/${RECORDING_ID}`;
const liveStart = {
	method: "PUT",
	headers: { "content-type": "application/json" },
	body: JSON.stringify({
		source: "live",
		startedAt: "2026-12-28T01:00:00.000Z",
	}),
};

describe("PUT recording (E7)", () => {
	it.each([
		{
			name: "creates a live recording",
			status: 201,
			body: {
				recordingId: RECORDING_ID,
				source: "live",
				status: "recording",
				microphone: "builtin",
				captureSource: "fullScreen",
				startedAt: "2026-12-28T01:00:00.000Z",
			},
		},
	])("$name for a recorder", async ({ status, body }) => {
		const { call } = setup();
		const response = await call(recorder, recordingPath, liveStart);
		expect(response.status).toBe(status);
		expect(await response.json()).toEqual(body);
	});

	it("answers the same request again with 200", async () => {
		const { call } = setup();
		await call(recorder, recordingPath, liveStart);
		expect((await call(recorder, recordingPath, liveStart)).status).toBe(200);
	});

	it.each([
		{
			name: "no session",
			actor: null,
			status: 401,
			code: "invalidCredentials",
		},
		{
			name: "a user without the record permission",
			actor: viewer,
			status: 403,
			code: "forbidden",
		},
		{
			name: "another tenant's user",
			actor: outsiderTenantUser,
			status: 404,
			code: "notFound",
		},
		{
			name: "a user outside the consultation's organization",
			actor: westRecorder,
			status: 404,
			code: "notFound",
		},
	])("rejects $name", async ({ actor, status, code }) => {
		const { call } = setup();
		const response = await call(actor, recordingPath, liveStart);
		expect(response.status).toBe(status);
		expect(await response.json()).toEqual({ error: { code } });
	});

	it.each([
		{ name: "an unknown source", body: { source: "stream" } },
		{
			name: "a non UUID recording id",
			path: `/consultations/${CONSULTATION_ID}/recordings/not-a-uuid`,
			body: { source: "upload" },
		},
		{ name: "a live recording without startedAt", body: { source: "live" } },
	])("rejects $name with invalidRequest", async ({ body, path }) => {
		const { call } = setup();
		const response = await call(recorder, path ?? recordingPath, {
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		});
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: { code: "invalidRequest" },
		});
	});

	it("returns 409 consentIncomplete while a participant has declined", async () => {
		const { call } = setup(["granted", "declined"]);
		const response = await call(recorder, recordingPath, liveStart);
		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: { code: "consentIncomplete" },
		});
	});
});

describe("PUT audio chunk (E8)", () => {
	const chunkPath = (sequence: number) =>
		`${recordingPath}/audio-chunks/${sequence}`;
	async function startRecording(call: ReturnType<typeof setup>["call"]) {
		await call(recorder, recordingPath, liveStart);
	}
	async function putChunk(
		call: ReturnType<typeof setup>["call"],
		sequence: number,
		bytes: Uint8Array,
		shaHeader?: string,
	) {
		return call(recorder, chunkPath(sequence), {
			method: "PUT",
			headers: {
				"content-type": "audio/wav",
				"x-chunk-sha256": shaHeader ?? (await sha256Hex(bytes)),
			},
			body: bytes,
		});
	}

	it("stores a chunk, answers the same chunk with 200, and rejects different content with 409", async () => {
		const { call } = setup();
		await startRecording(call);
		const bytes = validWavBytes(320);
		const created = await putChunk(call, 1, bytes);
		expect(created.status).toBe(201);
		expect(await created.json()).toEqual({ sequence: 1, byteSize: 364 });
		expect((await putChunk(call, 1, bytes)).status).toBe(200);
		const different = validWavBytes(640);
		const conflict = await putChunk(call, 1, different);
		expect(conflict.status).toBe(409);
		expect(await conflict.json()).toEqual({ error: { code: "chunkConflict" } });
	});

	it.each([
		{
			name: "a checksum that does not match the body",
			bytes: () => validWavBytes(320),
			header: () => SHA_OF_EMPTY,
			status: 400,
			code: "checksumMismatch",
		},
		{
			name: "a body that is not WAV",
			bytes: () => new Uint8Array(100),
			header: undefined,
			status: 422,
			code: "invalidAudio",
		},
		{
			name: "a body over one chunk",
			bytes: () => new Uint8Array(1920045),
			header: undefined,
			status: 413,
			code: "payloadTooLarge",
		},
	])("rejects $name", async ({ bytes, header, status, code }) => {
		const { call } = setup();
		await startRecording(call);
		const body = bytes();
		const response = await putChunk(call, 1, body, header?.());
		expect(response.status).toBe(status);
		expect(await response.json()).toEqual({ error: { code } });
	});

	it("rejects a request without the checksum header as invalidRequest", async () => {
		const { call } = setup();
		await startRecording(call);
		const response = await call(recorder, chunkPath(1), {
			method: "PUT",
			headers: { "content-type": "audio/wav" },
			body: validWavBytes(320),
		});
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: { code: "invalidRequest" },
		});
	});
});

describe("PUT screen capture (E9)", () => {
	const capturePath = (sequence: number) =>
		`${recordingPath}/screen-captures/${sequence}`;
	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9]);

	it("stores a capture, answers 200 for the same one, and rejects a reused offset", async () => {
		const { call } = setup();
		await call(recorder, recordingPath, liveStart);
		const put = (sequence: number, offset: string) =>
			call(recorder, capturePath(sequence), {
				method: "PUT",
				headers: { "content-type": "image/jpeg", "x-offset-ms": offset },
				body: jpeg,
			});
		expect((await put(1, "4000")).status).toBe(201);
		expect((await put(1, "4000")).status).toBe(200);
		const reused = await put(2, "4000");
		expect(reused.status).toBe(409);
		expect(await reused.json()).toEqual({
			error: { code: "captureOffsetConflict" },
		});
	});

	it("rejects a body that is not a JPEG and a missing offset as invalidRequest", async () => {
		const { call } = setup();
		await call(recorder, recordingPath, liveStart);
		const notJpeg = await call(recorder, capturePath(1), {
			method: "PUT",
			headers: { "content-type": "text/plain", "x-offset-ms": "1" },
			body: jpeg,
		});
		expect(notJpeg.status).toBe(400);
		const noOffset = await call(recorder, capturePath(1), {
			method: "PUT",
			headers: { "content-type": "image/jpeg" },
			body: jpeg,
		});
		expect(noOffset.status).toBe(400);
	});
});

describe("POST finish (E10)", () => {
	it("finishes after the chunks arrive and reports the gap when one is missing", async () => {
		const { call } = setup();
		await call(recorder, recordingPath, liveStart);
		const put = async (sequence: number, bytes: Uint8Array) =>
			call(recorder, `${recordingPath}/audio-chunks/${sequence}`, {
				method: "PUT",
				headers: {
					"content-type": "audio/wav",
					"x-chunk-sha256": await sha256Hex(bytes),
				},
				body: bytes,
			});
		const gapResponse = await call(recorder, `${recordingPath}/finish`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ endedAt: "2026-12-28T01:02:00.000Z" }),
		});
		expect(gapResponse.status).toBe(409);
		expect(await gapResponse.json()).toEqual({
			error: { code: "sequenceGap", missingSequences: [1] },
		});
		expect((await put(1, validWavBytes(320))).status).toBe(201);
		const finished = await call(recorder, `${recordingPath}/finish`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ endedAt: "2026-12-28T01:02:00.000Z" }),
		});
		expect(finished.status).toBe(200);
		expect(await finished.json()).toEqual({
			status: "transcribing",
			chunkCount: 1,
			durationMs: 10,
		});
	});

	it("refuses a live finish without endedAt as invalidRequest", async () => {
		const { call } = setup();
		await call(recorder, recordingPath, liveStart);
		const response = await call(recorder, `${recordingPath}/finish`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ endedAt: "not a time" }),
		});
		expect(response.status).toBe(400);
	});
});

describe("GET media (E13, E14)", () => {
	it("returns the audio chunk to a reviewer as WAV and forbids a recorder", async () => {
		const { state, call } = setup();
		seedRecording(state, { id: RECORDING_ID, consultationId: CONSULTATION_ID });
		state.chunks.push({
			recordingId: RECORDING_ID,
			sequence: 1,
			byteSize: 364,
			sha256: SHA_OF_EMPTY,
			objectKey: "k1",
			transcribedAt: null,
		});
		state.objects.set("k1", validWavBytes(320));
		const ok = await call(reviewer, `${recordingPath}/audio/1`);
		expect(ok.status).toBe(200);
		expect(ok.headers.get("content-type")).toBe("audio/wav");
		expect(new Uint8Array(await ok.arrayBuffer()).byteLength).toBe(364);
		const forbidden = await call(recorder, `${recordingPath}/audio/1`);
		expect(forbidden.status).toBe(403);
		expect((await call(reviewer, `${recordingPath}/audio/9`)).status).toBe(404);
	});

	it("returns the requested part of the audio so that a player can seek", async () => {
		const { state, call } = setup();
		seedRecording(state, { id: RECORDING_ID, consultationId: CONSULTATION_ID });
		state.chunks.push({
			recordingId: RECORDING_ID,
			sequence: 1,
			byteSize: 364,
			sha256: SHA_OF_EMPTY,
			objectKey: "k1",
			transcribedAt: null,
		});
		const stored = validWavBytes(320);
		state.objects.set("k1", stored);
		const part = await call(reviewer, `${recordingPath}/audio/1`, {
			headers: { range: "bytes=44-143" },
		});
		expect(part.status).toBe(206);
		expect(part.headers.get("content-range")).toBe("bytes 44-143/364");
		expect(part.headers.get("accept-ranges")).toBe("bytes");
		expect(new Uint8Array(await part.arrayBuffer())).toEqual(
			stored.slice(44, 144),
		);
		const beyond = await call(reviewer, `${recordingPath}/audio/1`, {
			headers: { range: "bytes=364-" },
		});
		expect(beyond.status).toBe(416);
		expect(beyond.headers.get("content-range")).toBe("bytes */364");
	});

	it("answers a user of another tenant with 404 for a consultation's audio, not 403", async () => {
		const { state, call } = setup();
		seedRecording(state, { id: RECORDING_ID, consultationId: CONSULTATION_ID });
		state.chunks.push({
			recordingId: RECORDING_ID,
			sequence: 1,
			byteSize: 364,
			sha256: SHA_OF_EMPTY,
			objectKey: "k1",
			transcribedAt: null,
		});
		state.objects.set("k1", validWavBytes(320));
		const response = await call(outsiderTenantUser, `${recordingPath}/audio/1`);
		expect(response.status).toBe(404);
		expect((await response.json()).error.code).toBe("notFound");
	});

	it("returns a screen capture to a recorder as JPEG", async () => {
		const { state, call } = setup();
		seedRecording(state, { id: RECORDING_ID, consultationId: CONSULTATION_ID });
		state.screenCaptures.push({
			recordingId: RECORDING_ID,
			sequence: 1,
			offsetMs: 0,
			byteSize: 2,
			objectKey: "s1",
		});
		state.objects.set("s1", new Uint8Array([1, 2]));
		const response = await call(recorder, `${recordingPath}/screen-captures/1`);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/jpeg");
		expect(
			(await call(viewer, `${recordingPath}/screen-captures/1`)).status,
		).toBe(403);
	});
});

describe("monthly usage limit on recordings", () => {
	const limitReachedGate = (
		recordingSeconds: number,
	): TenantMonthlyUsageGate => ({
		monthlyUsages: {
			findByTenantAndMonth: async () => ({
				tenantId: tenant.id,
				utcMonth: "2027-01" as UtcMonth,
				recordingSeconds,
				questionCount: 0,
			}),
			addWithinLimit: async () => ({ outcome: "limitExceeded" }),
		},
		hasContract: async () => true,
		limit: { recordingSeconds: 600, questionCount: 3 },
	});

	it("refuses a new recording with 403 and the reset time once the monthly recording limit is reached", async () => {
		const { call } = setup(["granted"], limitReachedGate(600));
		const response = await call(recorder, recordingPath, liveStart);
		expect(response.status).toBe(403);
		const body = (await response.json()) as {
			error: { code: string; limitKind: string; resetAtIso: string };
		};
		expect(body.error).toEqual({
			code: "monthlyUsageLimitReached",
			limitKind: "recordingSeconds",
			resetAtIso: "2027-01-01T00:00:00.000Z",
		});
	});

	it("refuses the first audio chunk of a recording at the limit with 403", async () => {
		const { call } = setup(["granted"], limitReachedGate(600));
		const bytes = new Uint8Array([1, 2, 3]);
		const response = await call(recorder, `${recordingPath}/audio-chunks/1`, {
			method: "PUT",
			headers: {
				"content-type": "audio/wav",
				"x-chunk-sha256": await sha256Hex(bytes),
			},
			body: bytes,
		});
		expect(response.status).toBe(403);
	});

	it("starts a recording normally while the flag is off (no gate)", async () => {
		const { call } = setup(["granted"]);
		const response = await call(recorder, recordingPath, liveStart);
		expect(response.status).toBe(201);
	});
});

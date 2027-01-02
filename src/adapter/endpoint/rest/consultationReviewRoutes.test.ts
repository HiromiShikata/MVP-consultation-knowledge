import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Role } from "../../../domain/entity/Role";
import type { User } from "../../../domain/entity/User";
import {
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { InMemoryTenantAuditLogRepository } from "../../../domain/usecase/testDoubles";
import {
	InMemoryConsultations,
	InMemoryMasks,
	InMemoryParticipants,
	InMemoryPassages,
	InMemoryRecordings,
	InMemorySummaries,
} from "../../../domain/usecase/testing/inMemoryConsultationReview";
import {
	CONSULTATION_ID,
	consultationOf,
	maskOf,
	participantOf,
	passageOf,
	recordingOf,
	summaryOf,
	TENANT_ID,
} from "../../../domain/usecase/testing/consultationReviewFixtures";
import {
	createConsultationReviewRoutes,
	type ConsultationReviewDeps,
} from "./consultationReviewRoutes";
import type { KnowledgeDeps } from "./restTypes";
import type { Organization } from "../../../domain/entity/Organization";
import type { Tenant } from "../../../domain/entity/Tenant";

const tenant: Tenant = {
	id: TENANT_ID,
	slug: "sample-kintai",
	companyName: "勤怠サービス",
	industry: null,
	retentionDays: 1095,
	status: "active",
};
const root: Organization = {
	id: "organization-root",
	tenantId: TENANT_ID,
	name: "本社",
	parentId: null,
};
const care: Organization = {
	id: "organization-care",
	tenantId: TENANT_ID,
	name: "相談部",
	parentId: root.id,
};
const password = "example-password";

const sessionCookie = (token: string) => ({
	cookie: `knowledge_session=${token}`,
});

function roleOf(
	id: string,
	permissions: Role["permissions"],
	viewScope: Role["viewScope"],
): Role {
	return {
		id,
		tenantId: TENANT_ID,
		name: id,
		fixed: null,
		permissions,
		viewScope,
	};
}

function userOf(
	id: string,
	organizationId: string,
	options: { tenantId?: string; status?: User["status"] } = {},
): User {
	return {
		id,
		tenantId: options.tenantId ?? TENANT_ID,
		name: `利用者 ${id}`,
		email: `${id}@example.com`,
		organizationId,
		status: options.status ?? "active",
		passwordHash: `password:${password}`,
	};
}

type Fixture = {
	app: Hono;
	consultations: InMemoryConsultations;
	passages: InMemoryPassages;
	masks: InMemoryMasks;
	summaries: InMemorySummaries;
};

function fixtureFor(
	options: {
		consultationStatus?: "awaitingReview" | "transcribing";
		complete?: boolean;
		withPassage?: boolean;
		reviewerScope?: Role["viewScope"];
	} = {},
): Fixture {
	const reviewer = userOf("reviewer", root.id);
	const recorder = userOf("recorder", care.id);
	const outsider = userOf("outsider", care.id);
	const otherRecorder = userOf("other-recorder", root.id);
	const suspendedRecorder = userOf("suspended-recorder", root.id, {
		status: "suspended",
	});
	const otherTenantRecorder = userOf("other-tenant-recorder", root.id, {
		tenantId: "tenant-other",
	});
	const roles = [
		roleOf(
			"role-review",
			["reviewConsultation"],
			options.reviewerScope ?? {
				kind: "wholeTenant",
			},
		),
		roleOf("role-record", ["recordConsultation"], { kind: "ownConsultations" }),
		roleOf("role-ask", ["askQuestion"], { kind: "ownConsultations" }),
		roleOf("role-record-care", ["recordConsultation"], {
			kind: "selectedOrganizations",
			organizationIds: [care.id],
			includeChildren: false,
		}),
	];
	const grants = [
		{ userId: reviewer.id, roleId: "role-review" },
		...(options.reviewerScope
			? [{ userId: reviewer.id, roleId: "role-record-care" }]
			: []),
		{ userId: recorder.id, roleId: "role-record" },
		{ userId: outsider.id, roleId: "role-ask" },
		{ userId: otherRecorder.id, roleId: "role-record" },
		{ userId: suspendedRecorder.id, roleId: "role-record" },
		{ userId: otherTenantRecorder.id, roleId: "role-record" },
	];
	const sessions = new InMemorySessionRepository();
	for (const [token, userId] of [
		["token-reviewer", reviewer.id],
		["token-recorder", recorder.id],
		["token-outsider", outsider.id],
		["token-other-recorder", otherRecorder.id],
	] as const)
		void sessions.save({
			tokenHash: `hash:${token}`,
			userId,
			tenantId: TENANT_ID,
			expiresAtIso: "2030-01-01T00:00:00.000Z",
		});
	const consultation = consultationOf({
		status: options.consultationStatus ?? "awaitingReview",
		assigneeUserId: recorder.id,
		organizationId: care.id,
	});
	const consultations = new InMemoryConsultations([consultation]);
	const passages = new InMemoryPassages(
		options.withPassage === false
			? []
			: [
					passageOf({
						id: "passage-1",
						speaker:
							options.complete === false
								? null
								: { kind: "participant", participantId: "p-1" },
						text: "北川です",
						maskedText: "■■です",
					}),
				],
	);
	const masks = new InMemoryMasks(
		options.complete === false
			? [
					maskOf({
						id: "mask-proposed",
						passageId: "passage-1",
						decision: "proposed",
					}),
				]
			: [],
	);
	const summaries = new InMemorySummaries(
		options.complete === false ? null : summaryOf(),
	);
	const deps: ConsultationReviewDeps = {
		users: new InMemoryUserRepository([
			reviewer,
			recorder,
			outsider,
			otherRecorder,
			suspendedRecorder,
			otherTenantRecorder,
		]),
		sessions,
		invitations: undefinedInvitations(),
		organizations: new InMemoryOrganizationRepository([root, care]),
		roles: new InMemoryRoleRepository(roles),
		grants: new InMemoryUserRoleGrantRepository(grants),
		tenants: new InMemoryTenantRepository([tenant]),
		auditLogs: new InMemoryTenantAuditLogRepository(),
		clock: { nowIso: () => "2026-12-29T01:00:00.000Z" },
		newSessionToken: () => "unused",
		newInvitationToken: () => "unused",
		hashToken: async (value: string) => `hash:${value}`,
		hashPassword: async (value: string) => `password:${value}`,
		verifyPassword: async () => false,
		consultationRepositories: {
			consultations,
			recordings: new InMemoryRecordings(recordingOf({ status: "saved" })),
			passages,
			participants: new InMemoryParticipants([participantOf("p-1")]),
			masks,
			summaries,
		},
		consultation: {
			referenceDocuments: { listByConsultation: async () => [] },
		},
		indexConsultationPassages: async () => "ok",
		newId: () => "new-id",
	};
	const app = new Hono();
	app.route("/api", createConsultationReviewRoutes(deps));
	return { app, consultations, passages, masks, summaries };
}

function undefinedInvitations() {
	return {
		findByTokenHash: async () => null,
		save: async () => undefined,
		findByEmail: async () => null,
	} as unknown as KnowledgeDeps["invitations"];
}

async function call(
	fixture: Fixture,
	method: string,
	path: string,
	token: string | null,
	body?: unknown,
) {
	const headers: Record<string, string> = token ? sessionCookie(token) : {};
	if (body !== undefined) headers["content-type"] = "application/json";
	const response = await fixture.app.request(
		`/api/consultations/${CONSULTATION_ID}${path}`,
		{
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
		},
	);
	return {
		status: response.status,
		json: (await response.json().catch(() => null)) as unknown,
	};
}

describe("consultation review routes", () => {
	it("lists only active recorders in the reviewer's tenant without user management permission", async () => {
		const fixture = fixtureFor();
		const result = await fixture.app.request("/api/speaker-options", {
			headers: sessionCookie("token-reviewer"),
		});
		expect(result.status).toBe(200);
		expect(await result.json()).toMatchObject({
			users: [
				{ id: "recorder", name: "利用者 recorder" },
				{ id: "other-recorder", name: "利用者 other-recorder" },
			],
		});
	});

	it("offers active same-tenant users as addressees independently of speaker permissions", async () => {
		const fixture = fixtureFor();
		const result = await fixture.app.request("/api/speaker-options", {
			headers: sessionCookie("token-reviewer"),
		});
		expect(result.status).toBe(200);
		const body = (await result.json()) as {
			users: { id: string; name: string }[];
			addressees: { id: string; name: string }[];
		};
		expect(body.users).toEqual([
			{ id: "recorder", name: "利用者 recorder" },
			{ id: "other-recorder", name: "利用者 other-recorder" },
		]);
		expect(body.addressees).toEqual(
			expect.arrayContaining([
				{ id: "outsider", name: "利用者 outsider" },
				{ id: "recorder", name: "利用者 recorder" },
			]),
		);
		expect(body.addressees.map(({ id }) => id)).not.toContain(
			"other-tenant-recorder",
		);
		expect(body.addressees.map(({ id }) => id)).not.toContain(
			"suspended-recorder",
		);
	});

	it("does not allow a user with only askQuestion to list speakers", async () => {
		const fixture = fixtureFor();
		const result = await fixture.app.request("/api/speaker-options", {
			headers: sessionCookie("token-outsider"),
		});
		expect(result.status).toBe(403);
	});

	const cases: {
		name: string;
		method: string;
		path: string;
		token: string | null;
		body?: unknown;
		expectedStatus: number;
		expectedCode?: string;
	}[] = [
		{
			name: "no session is 401",
			method: "GET",
			path: "/passages",
			token: null,
			expectedStatus: 401,
			expectedCode: "invalidCredentials",
		},
		{
			name: "a user without the permission is 403",
			method: "GET",
			path: "/passages",
			token: "token-outsider",
			expectedStatus: 403,
			expectedCode: "forbidden",
		},
		{
			name: "the assignee can read passages with the record permission",
			method: "GET",
			path: "/passages",
			token: "token-recorder",
			expectedStatus: 200,
		},
		{
			name: "a recorder who is not the assignee gets 404",
			method: "GET",
			path: "/passages",
			token: "token-other-recorder",
			expectedStatus: 404,
			expectedCode: "notFound",
		},
		{
			name: "limit above 200 is invalid",
			method: "GET",
			path: "/passages?limit=201",
			token: "token-reviewer",
			expectedStatus: 400,
			expectedCode: "invalidRequest",
		},
		{
			name: "an unknown status target is invalid",
			method: "PUT",
			path: "/status",
			token: "token-reviewer",
			body: { target: "recording" },
			expectedStatus: 400,
			expectedCode: "invalidRequest",
		},
		{
			name: "a speaker of an unknown kind is invalid",
			method: "PUT",
			path: "/passages/passage-1/speaker",
			token: "token-reviewer",
			body: { speaker: { kind: "robot" } },
			expectedStatus: 400,
			expectedCode: "invalidRequest",
		},
		{
			name: "a non-string note is invalid",
			method: "PUT",
			path: "/passages/passage-1/expert-note",
			token: "token-reviewer",
			body: { note: 12 },
			expectedStatus: 400,
			expectedCode: "invalidRequest",
		},
		{
			name: "an unknown mask decision is invalid",
			method: "PUT",
			path: "/masks/mask-1/decision",
			token: "token-reviewer",
			body: { decision: "maybe" },
			expectedStatus: 400,
			expectedCode: "invalidRequest",
		},
		{
			name: "an unknown mask kind is invalid",
			method: "POST",
			path: "/passages/passage-1/masks",
			token: "token-reviewer",
			body: { kind: "email", startChar: 0, endChar: 1 },
			expectedStatus: 400,
			expectedCode: "invalidRequest",
		},
		{
			name: "a summary without every field is invalid",
			method: "PUT",
			path: "/summary",
			token: "token-reviewer",
			body: { desireText: "x" },
			expectedStatus: 400,
			expectedCode: "invalidRequest",
		},
		{
			name: "confirming with an open proposed mask lists it as unresolved",
			method: "PUT",
			path: "/status",
			token: "token-reviewer",
			body: { target: "confirmed" },
			expectedStatus: 409,
			expectedCode: "confirmationIncomplete",
		},
		{
			name: "a recorder cannot confirm",
			method: "PUT",
			path: "/status",
			token: "token-recorder",
			body: { target: "confirmed" },
			expectedStatus: 403,
			expectedCode: "forbidden",
		},
		{
			name: "a manual mask is created",
			method: "POST",
			path: "/passages/passage-1/masks",
			token: "token-reviewer",
			body: { kind: "address", startChar: 2, endChar: 3 },
			expectedStatus: 201,
		},
	];
	it.each(cases)(
		"$name",
		async ({ method, path, token, body, expectedStatus, expectedCode }) => {
			const fixture = fixtureFor({ complete: false });
			const result = await call(fixture, method, path, token, body);
			expect(result.status).toBe(expectedStatus);
			if (expectedCode !== undefined)
				expect(result.json).toMatchObject({ error: { code: expectedCode } });
		},
	);

	it("does not show the original text to a reviewer whose review permission covers only another organization", async () => {
		const fixture = fixtureFor({
			reviewerScope: {
				kind: "selectedOrganizations",
				organizationIds: [root.id],
				includeChildren: false,
			},
		});
		const reviewer = await call(fixture, "GET", "/passages", "token-reviewer");
		expect(reviewer.status).toBe(200);
		expect(reviewer.json).toMatchObject({
			items: [expect.not.objectContaining({ text: expect.anything() })],
		});
	});

	it("hides the original text and note from a recorder but shows them to a reviewer", async () => {
		const fixture = fixtureFor();
		const recorder = await call(fixture, "GET", "/passages", "token-recorder");
		const reviewer = await call(fixture, "GET", "/passages", "token-reviewer");
		expect(recorder.json).toMatchObject({
			total: 1,
			items: [expect.not.objectContaining({ text: expect.anything() })],
		});
		expect(reviewer.json).toMatchObject({
			items: [{ text: "北川です", expertNote: null, timeLabel: "18:42" }],
		});
	});

	it("assigns and clears an optional addressee without exposing unmasked text", async () => {
		const fixture = fixtureFor();
		const path = "/passages/passage-1/addressee";
		const assigned = await call(fixture, "PUT", path, "token-reviewer", {
			addresseeUserId: "recorder",
		});
		expect(assigned.status).toBe(200);
		const reviewer = await call(fixture, "GET", "/passages", "token-reviewer");
		expect(reviewer.json).toMatchObject({
			items: [
				{
					addressee: { id: "recorder", name: "利用者 recorder" },
					text: "北川です",
					maskedText: "■■です",
				},
			],
		});
		const recorder = await call(fixture, "GET", "/passages", "token-recorder");
		expect(recorder.json).toMatchObject({
			items: [
				{
					addressee: { id: "recorder", name: "利用者 recorder" },
					maskedText: "■■です",
				},
			],
		});
		expect((recorder.json as { items: object[] }).items[0]).not.toHaveProperty(
			"text",
		);
		const cleared = await call(fixture, "PUT", path, "token-reviewer", {
			addresseeUserId: null,
		});
		expect(cleared.status).toBe(200);
		expect(
			(await call(fixture, "GET", "/passages", "token-reviewer")).json,
		).toMatchObject({
			items: [{ addressee: null }],
		});
	});

	it("assigns only a participant of the consultation and hides their name from non-reviewers", async () => {
		const fixture = fixtureFor();
		const path = "/passages/passage-1/addressee";
		expect(
			(
				await call(fixture, "PUT", path, "token-reviewer", {
					addresseeUserId: null,
					addresseeParticipantId: "p-1",
				})
			).status,
		).toBe(200);
		expect(
			(await call(fixture, "GET", "/passages", "token-recorder")).json,
		).toMatchObject({
			items: [{ addressee: { id: "participant:p-1", name: "お客様" } }],
		});
		expect(
			(
				await call(fixture, "PUT", path, "token-reviewer", {
					addresseeUserId: null,
					addresseeParticipantId: "not-in-consultation",
				})
			).status,
		).toBe(422);
		expect(
			(await call(fixture, "GET", "/passages", "token-recorder")).json,
		).toMatchObject({ items: [{ addressee: { id: "participant:p-1" } }] });
	});

	it("rejects a user from another tenant without changing the addressee", async () => {
		const fixture = fixtureFor();
		const result = await call(
			fixture,
			"PUT",
			"/passages/passage-1/addressee",
			"token-reviewer",
			{
				addresseeUserId: "other-tenant-recorder",
			},
		);
		expect(result.status).toBe(422);
		expect(result.json).toMatchObject({ error: { code: "invalidReference" } });
		expect(
			(await call(fixture, "GET", "/passages", "token-reviewer")).json,
		).toMatchObject({
			items: [{ addressee: null }],
		});
	});

	it("enforces the existing review permission and consultation state gate", async () => {
		const fixture = fixtureFor();
		const path = "/passages/passage-1/addressee";
		const body = { addresseeUserId: "recorder" };
		expect(
			(await call(fixture, "PUT", path, "token-recorder", body)).status,
		).toBe(403);
		expect(
			(
				await call(
					fixtureFor({ consultationStatus: "transcribing" }),
					"PUT",
					path,
					"token-reviewer",
					body,
				)
			).status,
		).toBe(409);
		expect(
			(await call(fixture, "GET", "/passages", "token-reviewer")).json,
		).toMatchObject({
			items: [{ addressee: null }],
		});
	});

	it("confirms a complete consultation and returns its confirmation time", async () => {
		const fixture = fixtureFor();
		const result = await call(fixture, "PUT", "/status", "token-reviewer", {
			target: "confirmed",
		});
		expect(result).toEqual({
			status: 200,
			json: { status: "confirmed", confirmedAt: "2026-12-29T01:00:00.000Z" },
		});
	});

	it("returns the summary with only the documented fields", async () => {
		const fixture = fixtureFor();
		const result = await call(fixture, "GET", "/summary", "token-reviewer");
		expect(result.json).toEqual({
			desireText: "白い勤怠設定",
			decisionText: "代替の部材で対応",
			decisionReasonText: "",
			nextActionText: "",
			source: "ai",
			updatedAt: "2026-12-20T02:00:00.000Z",
		});
	});

	it("reports a missing consultation as 404 for a reviewer of this tenant", async () => {
		const fixture = fixtureFor({ withPassage: false });
		const result = await fixture.app.request(
			"/api/consultations/unknown/passages",
			{ headers: sessionCookie("token-reviewer") },
		);
		expect(result.status).toBe(404);
	});
});

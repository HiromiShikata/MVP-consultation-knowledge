import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Organization } from "../../../domain/entity/Organization";
import type { Role } from "../../../domain/entity/Role";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";
import { D1InvitationRepository } from "../../repository/d1/D1InvitationRepository";
import { D1OrganizationRepository } from "../../repository/d1/D1OrganizationRepository";
import { D1RoleRepository } from "../../repository/d1/D1RoleRepository";
import { D1SessionRepository } from "../../repository/d1/D1SessionRepository";
import { D1TenantAuditLogRepository } from "../../repository/d1/D1TenantAuditLogRepository";
import { D1TenantRepository } from "../../repository/d1/D1TenantRepository";
import { D1UserRepository } from "../../repository/d1/D1UserRepository";
import { D1UserRoleGrantRepository } from "../../repository/d1/D1UserRoleGrantRepository";
import { createD1QuestionRepositories } from "../../repository/d1/D1QuestionRepository";
import { createNodeSqliteDatabase } from "../../repository/d1/nodeSqliteDatabase";
import type { ConsultationAi } from "../../../domain/usecase/consultationPorts";
import { createQuestionRoutes } from "./questionRoutes";
import { createTenantRoutes } from "./tenantRoutes";
import { createAuth } from "./auth";
import type { KnowledgeDeps } from "./restTypes";
import type { QuestionRouteDeps } from "./questionRoutes";

const migration = (name: string) =>
	readFileSync(
		fileURLToPath(new URL(`../../../../migrations/${name}`, import.meta.url)),
		"utf8",
	);

const NOW = "2026-12-29T01:00:00.000Z";
const TENANT = "tenant-sample-kintai";
const TOKEN = {
	aoki: "token-aoki",
	nishimura: "token-nishimura",
	mita: "token-mita",
	none: "token-none",
} as const;

type AiBehavior = "answer" | "unavailable";

function stubAi(behavior: {
	current: AiBehavior;
	evidence: unknown[];
}): ConsultationAi {
	return {
		mode: "fixture",
		modelIds: {
			transcription: "t",
			masking: "m",
			summary: "s",
			embedding: "e",
			answer: "a",
		},
		transcribe: async () => {
			throw new Error("not used");
		},
		proposeMasks: async () => {
			throw new Error("not used");
		},
		summarize: async () => {
			throw new Error("not used");
		},
		embed: async () =>
			behavior.current === "unavailable"
				? { status: "failed", reason: "unavailable" }
				: { status: "ok", modelId: "e", vectors: [[1, 0]] },
		answer: async (input) => {
			behavior.evidence.push(...input.evidence);
			return {
				status: "ok",
				answerable: true,
				answerText: "相談の席は保護者の隣です。",
				citedEvidenceIds: input.evidence.map((item) => item.id).slice(0, 1),
			};
		},
	};
}

let usageIds = 0;

function createHarness() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec("PRAGMA foreign_keys = ON");
	sqlite.exec(migration("0001_foundation.sql"));
	sqlite.exec(migration("0002_consultation.sql"));
	sqlite.exec(migration("0003_permission_keys.sql"));
	sqlite.exec(migration("0004_user_last_login.sql"));
	sqlite.exec(migration("0005_evidence_provenance.sql"));
	sqlite.exec(migration("0006_reference_document_kind.sql"));
	sqlite.exec(migration("0007_question_evidence_conflicts.sql"));
	sqlite.exec(migration("0008_passage_addressee_participant.sql"));
	const db = createNodeSqliteDatabase(sqlite);
	const batching = {
		...db,
		batch: async (statements: { run(): Promise<unknown> }[]) => {
			for (const statement of statements) await statement.run();
		},
	};
	const behavior: { current: AiBehavior; evidence: unknown[] } = {
		current: "answer",
		evidence: [],
	};
	const deps: KnowledgeDeps & QuestionRouteDeps = {
		users: new D1UserRepository(db),
		sessions: new D1SessionRepository(db),
		invitations: new D1InvitationRepository(db),
		organizations: new D1OrganizationRepository(db),
		roles: new D1RoleRepository(db),
		grants: new D1UserRoleGrantRepository(db),
		tenants: new D1TenantRepository(db),
		auditLogs: new D1TenantAuditLogRepository(db),
		clock: { nowIso: () => NOW },
		newSessionToken: () => "unused",
		newInvitationToken: () => "unused",
		hashToken: async (value: string) => `hash:${value}`,
		hashPassword: async (value: string) => `password:${value}`,
		loginRateLimits: { disabledForLocalDevelopment: true },
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `password:${value}`,
		ai: stubAi(behavior),
		newId: () => `generated-${++usageIds}`,
		questionRepositories: createD1QuestionRepositories(batching),
	};
	const app = new Hono();
	app.route("/api", createQuestionRoutes(deps));
	app.route("/api/tenant", createTenantRoutes(deps, createAuth(deps)));
	const seedRows = () => {
		const tenant: Tenant = {
			id: TENANT,
			slug: "sample-kintai",
			companyName: "勤怠サービス",
			industry: null,
			retentionDays: 1095,
			status: "active",
		};
		const organizations: Organization[] = [
			{ id: "org-honsha", tenantId: TENANT, name: "本社", parentId: null },
			{ id: "org-nishi", tenantId: TENANT, name: "西支店", parentId: null },
		];
		const roles: Role[] = [
			{
				id: "role-ask",
				tenantId: TENANT,
				name: "質問",
				fixed: null,
				permissions: ["askQuestion", "manageTenantSettings"],
				viewScope: { kind: "belongingOrganization" },
			},
			{
				id: "role-manage",
				tenantId: TENANT,
				name: "資料",
				fixed: null,
				permissions: ["manageReferenceDocuments"],
				viewScope: { kind: "belongingOrganization" },
			},
		];
		const users: User[] = [
			{
				id: "user-aoki",
				tenantId: TENANT,
				name: "青木",
				email: "aoki@example.com",
				organizationId: "org-honsha",
				status: "active",
				passwordHash: null,
			},
			{
				id: "user-nishimura",
				tenantId: TENANT,
				name: "西村",
				email: "nishimura@example.com",
				organizationId: "org-honsha",
				status: "active",
				passwordHash: null,
			},
			{
				id: "user-mita",
				tenantId: TENANT,
				name: "三田",
				email: "mita@example.com",
				organizationId: "org-nishi",
				status: "active",
				passwordHash: null,
			},
		];
		return { tenant, organizations, roles, users };
	};
	const seed = async () => {
		const rows = seedRows();
		await new D1TenantRepository(db).save(rows.tenant);
		await new D1OrganizationRepository(db).replaceAllByTenant(
			TENANT,
			rows.organizations,
		);
		for (const role of rows.roles) await new D1RoleRepository(db).save(role);
		for (const user of rows.users) await new D1UserRepository(db).save(user);
		await new D1UserRoleGrantRepository(db).replaceByUser("user-aoki", [
			{ userId: "user-aoki", roleId: "role-ask" },
		]);
		await new D1UserRoleGrantRepository(db).replaceByUser("user-nishimura", [
			{ userId: "user-nishimura", roleId: "role-ask" },
		]);
		await new D1UserRoleGrantRepository(db).replaceByUser("user-mita", [
			{ userId: "user-mita", roleId: "role-manage" },
		]);
		for (const [userId, token] of [
			["user-aoki", TOKEN.aoki],
			["user-nishimura", TOKEN.nishimura],
			["user-mita", TOKEN.mita],
		] as const)
			await new D1SessionRepository(db).save({
				tokenHash: `hash:${token}`,
				userId,
				tenantId: TENANT,
				expiresAtIso: "2027-12-29T00:00:00.000Z",
			});
		sqlite.exec(`
			INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id)
				VALUES ('consultation-1', '${TENANT}', 'org-honsha', 'user-aoki', '開始時期・勤怠データ移行・価格相談', '${NOW}', 'confirmed', 'user-aoki', '${NOW}', '2030-01-01T00:00:00.000Z', '${NOW}', 'user-nishimura');
			INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES ('recording-1', 'consultation-1', 'upload', 'recording', '${NOW}', '${NOW}');
			INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_participant_id, speaker_user_id)
				VALUES ('cp-1', 'consultation-1', 'recording-1', 1, 18000, 21000, 'お子様は保護者の隣が安心です', 'お子様は保護者の隣が安心です', NULL, NULL, NULL);
			INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES ('cp-1', 'consultation-1', 'e', '[1,0]');
		`);
	};
	const request = (
		path: string,
		init: {
			method?: string;
			token?: keyof typeof TOKEN | null;
			body?: unknown;
		} = {},
	) => {
		const headers: Record<string, string> = {
			"content-type": "application/json",
		};
		if (init.token) headers.cookie = `knowledge_session=${TOKEN[init.token]}`;
		return app.request(`/api${path}`, {
			method: init.method ?? "GET",
			headers,
			body: init.body === undefined ? undefined : JSON.stringify(init.body),
		});
	};
	return { request, seed, behavior, sqlite };
}

const ID = "3f2b8c1e-2d4a-4b6e-9a1f-0c7d5e8f9a10";

describe("question routes", () => {
	it("persists the tenant threshold and applies it to question evidence and citations", async () => {
		const harness = createHarness();
		await harness.seed();
		harness.sqlite.exec(`
			UPDATE users SET experience_start_year = 2022 WHERE id = 'user-aoki';
			UPDATE consultation_passages SET speaker_kind = 'staff', speaker_user_id = 'user-aoki' WHERE id = 'cp-1';
		`);
		const initial = await harness.request("/tenant", { token: "aoki" });
		expect(await initial.json()).toMatchObject({ minimumExperienceYears: 3 });
		const settings = {
			companyName: "業務支援",
			industry: null,
			retentionDays: 1095,
			minimumExperienceYears: 5,
		};
		const saved = await harness.request("/tenant", {
			method: "PUT",
			token: "aoki",
			body: settings,
		});
		expect(saved.status).toBe(200);
		expect(await saved.json()).toMatchObject({ minimumExperienceYears: 5 });
		expect(
			await (await harness.request("/tenant", { token: "aoki" })).json(),
		).toMatchObject({ minimumExperienceYears: 5 });
		const created = await harness.request(`/questions/${ID}`, {
			method: "PUT",
			token: "aoki",
			body: { text: "手順は？" },
		});
		expect(created.status).toBe(201);
		expect(harness.behavior.evidence).toContainEqual(
			expect.objectContaining({ id: "cp-1", trustLevel: "low" }),
		);
		expect(await created.json()).toMatchObject({
			answer: {
				citations: [
					expect.objectContaining({
						trust: expect.objectContaining({ level: "low" }),
					}),
				],
			},
		});
		const detail = await harness.request(`/questions/${ID}`, { token: "aoki" });
		expect(await detail.json()).toMatchObject({
			citations: [
				expect.objectContaining({
					trust: expect.objectContaining({ level: "low" }),
				}),
			],
		});
	});

	it("does not allow a user without tenant settings permission to change the threshold", async () => {
		const harness = createHarness();
		await harness.seed();
		const response = await harness.request("/tenant", {
			method: "PUT",
			token: "mita",
			body: {
				companyName: "業務支援",
				retentionDays: 1095,
				minimumExperienceYears: 5,
			},
		});
		expect(response.status).toBe(403);
		expect(
			await (await harness.request("/tenant", { token: "aoki" })).json(),
		).toMatchObject({ minimumExperienceYears: 3 });
	});

	it.each([
		{ name: "negative", value: -1 },
		{ name: "non-integer", value: 1.5 },
		{ name: "null", value: null },
		{ name: "non-numeric", value: "abc" },
	])(
		"rejects a $name minimum experience threshold without saving any settings",
		async ({ value }) => {
			const harness = createHarness();
			await harness.seed();
			harness.sqlite.exec(
				"UPDATE tenants SET minimum_experience_years = 5 WHERE id = 'tenant-sample-kintai'",
			);
			const before = await (
				await harness.request("/tenant", { token: "aoki" })
			).json();
			const response = await harness.request("/tenant", {
				method: "PUT",
				token: "aoki",
				body: {
					companyName: "変更しない",
					industry: "変更しない",
					retentionDays: 365,
					minimumExperienceYears: value,
				},
			});
			expect(response.status).toBe(422);
			expect(
				await (await harness.request("/tenant", { token: "aoki" })).json(),
			).toEqual(before);
			expect(
				harness.sqlite
					.prepare(
						"SELECT minimum_experience_years FROM tenants WHERE id = 'tenant-sample-kintai'",
					)
					.get(),
			).toMatchObject({ minimum_experience_years: 5 });
		},
	);

	it("preserves the existing minimum experience threshold when omitted from a settings update", async () => {
		const harness = createHarness();
		await harness.seed();
		harness.sqlite.exec(
			"UPDATE tenants SET minimum_experience_years = 5 WHERE id = 'tenant-sample-kintai'",
		);
		const response = await harness.request("/tenant", {
			method: "PUT",
			token: "aoki",
			body: { companyName: "変更後", industry: "サービス", retentionDays: 365 },
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			companyName: "変更後",
			minimumExperienceYears: 5,
		});
		expect(
			await (await harness.request("/tenant", { token: "aoki" })).json(),
		).toMatchObject({ companyName: "変更後", minimumExperienceYears: 5 });
	});

	it("rejects a request without a session with 401", async () => {
		const harness = createHarness();
		await harness.seed();
		expect(
			(
				await harness.request(`/questions/${ID}`, {
					method: "PUT",
					body: { text: "取込順" },
				})
			).status,
		).toBe(401);
		expect((await harness.request("/questions")).status).toBe(401);
	});

	it("rejects a user without askQuestion with 403", async () => {
		const harness = createHarness();
		await harness.seed();
		const response = await harness.request("/questions", { token: "mita" });
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({ error: { code: "forbidden" } });
	});

	const invalidRequests: {
		name: string;
		path: string;
		body: unknown;
		status: number;
		code: string;
	}[] = [
		{
			name: "a question ID that is not a UUID",
			path: "/questions/取込順",
			body: { text: "取込順" },
			status: 422,
			code: "invalidQuestionId",
		},
		{
			name: "an empty text",
			path: `/questions/${ID}`,
			body: { text: "" },
			status: 422,
			code: "invalidQuestionText",
		},
		{
			name: "a missing text",
			path: `/questions/${ID}`,
			body: {},
			status: 422,
			code: "invalidQuestionText",
		},
	];
	it.each(invalidRequests)(
		"rejects $name",
		async ({ path, body, status, code }) => {
			const harness = createHarness();
			await harness.seed();
			const response = await harness.request(path, {
				method: "PUT",
				token: "aoki",
				body,
			});
			expect(response.status).toBe(status);
			expect(await response.json()).toEqual({ error: { code } });
		},
	);

	it("saves the answer with 201, then returns the same result with 200 and a different text with 409", async () => {
		const harness = createHarness();
		await harness.seed();
		const created = await harness.request(`/questions/${ID}`, {
			method: "PUT",
			token: "aoki",
			body: { text: "取込順は？" },
		});
		expect(created.status).toBe(201);
		const body = (await created.json()) as {
			status: string;
			answer: {
				text: string;
				citations: { kind: string; passageId?: string; timeLabel: string }[];
			};
		};
		expect(body.status).toBe("answered");
		expect(body.answer.text).toBe("相談の席は保護者の隣です。");
		expect(body.answer.citations).toEqual([
			expect.objectContaining({
				kind: "consultationPassage",
				passageId: "cp-1",
				timeLabel: "0:18",
			}),
		]);
		expect(
			(
				await harness.request(`/questions/${ID}`, {
					method: "PUT",
					token: "aoki",
					body: { text: "取込順は？" },
				})
			).status,
		).toBe(200);
		expect(
			(
				await harness.request(`/questions/${ID}`, {
					method: "PUT",
					token: "aoki",
					body: { text: "別の文" },
				})
			).status,
		).toBe(409);
	});

	it("returns 404 for another user's question ID", async () => {
		const harness = createHarness();
		await harness.seed();
		await harness.request(`/questions/${ID}`, {
			method: "PUT",
			token: "aoki",
			body: { text: "取込順は？" },
		});
		const response = await harness.request(`/questions/${ID}`, {
			method: "PUT",
			token: "nishimura",
			body: { text: "取込順は？" },
		});
		expect(response.status).toBe(404);
		expect(
			(await harness.request(`/questions/${ID}`, { token: "nishimura" }))
				.status,
		).toBe(404);
	});

	it("returns 503 and saves nothing when the AI is unavailable", async () => {
		const harness = createHarness();
		await harness.seed();
		harness.behavior.current = "unavailable";
		const response = await harness.request(`/questions/${ID}`, {
			method: "PUT",
			token: "aoki",
			body: { text: "取込順は？" },
		});
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({ error: { code: "aiUnavailable" } });
		expect(
			harness.sqlite.prepare("SELECT COUNT(*) AS total FROM questions").get(),
		).toEqual({ total: 0 });
	});

	it("uses only evidence in the asker's scope, so an invisible passage gives noEvidence", async () => {
		const harness = createHarness();
		await harness.seed();
		harness.sqlite.exec(
			"UPDATE consultations SET organization_id = 'org-nishi', assignee_user_id = 'user-mita' WHERE id = 'consultation-1'",
		);
		const nishimura = await harness.request(`/questions/${ID}`, {
			method: "PUT",
			token: "nishimura",
			body: { text: "取込順は？" },
		});
		expect(await nishimura.json()).toMatchObject({
			status: "noEvidence",
			answer: null,
		});
		const aoki = await harness.request(
			"/questions/00000000-0000-4000-8000-000000000001",
			{ method: "PUT", token: "aoki", body: { text: "取込順は？" } },
		);
		expect(await aoki.json()).toMatchObject({
			status: "noEvidence",
			answer: null,
		});
	});

	it("pages the list of the asker's questions and rejects a bad page", async () => {
		const harness = createHarness();
		await harness.seed();
		await harness.request(`/questions/${ID}`, {
			method: "PUT",
			token: "aoki",
			body: { text: "取込順は？" },
		});
		const page = await harness.request("/questions?limit=1&offset=0", {
			token: "aoki",
		});
		expect(page.status).toBe(200);
		expect(await page.json()).toEqual({
			items: [
				expect.objectContaining({
					id: ID,
					text: "取込順は？",
					status: "answered",
					answerPreview: "相談の席は保護者の隣です。",
				}),
			],
			total: 1,
			limit: 1,
			offset: 0,
		});
		expect(
			(await harness.request("/questions?limit=0", { token: "aoki" })).status,
		).toBe(422);
		expect(
			(await harness.request("/questions?offset=-1", { token: "aoki" })).status,
		).toBe(422);
		expect(
			(await harness.request("/questions?limit=101", { token: "aoki" })).status,
		).toBe(422);
	});

	it("returns 404 for a question ID that does not exist", async () => {
		const harness = createHarness();
		await harness.seed();
		expect(
			(await harness.request(`/questions/${ID}`, { token: "aoki" })).status,
		).toBe(404);
	});
});

import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
	inMemoryQuestionPorts,
	stubConsultationAi,
} from "../../../domain/usecase/questionTestDoubles";
import { D1InvitationRepository } from "../../repository/d1/D1InvitationRepository";
import { D1OrganizationRepository } from "../../repository/d1/D1OrganizationRepository";
import { D1RoleRepository } from "../../repository/d1/D1RoleRepository";
import { D1SessionRepository } from "../../repository/d1/D1SessionRepository";
import { D1TenantAuditLogRepository } from "../../repository/d1/D1TenantAuditLogRepository";
import { D1TenantRepository } from "../../repository/d1/D1TenantRepository";
import { D1UserRepository } from "../../repository/d1/D1UserRepository";
import { D1UserRoleGrantRepository } from "../../repository/d1/D1UserRoleGrantRepository";
import { createNodeSqliteDatabase } from "../../repository/d1/nodeSqliteDatabase";
import { createQuestionRoutes } from "./questionRoutes";

describe("question PUT conflict response", () => {
	it("includes both conflicting quotations with their trust assessments", async () => {
		const sqlite = new DatabaseSync(":memory:");
		try {
			for (const name of [
				"0001_foundation.sql",
				"0002_consultation.sql",
				"0003_permission_keys.sql",
				"0004_user_last_login.sql",
				"0005_evidence_provenance.sql",
			]) {
				sqlite.exec(
					readFileSync(
						fileURLToPath(
							new URL(`../../../../migrations/${name}`, import.meta.url),
						),
						"utf8",
					),
				);
			}
			sqlite.exec(`
				INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'sample', '2026-01-01');
				INSERT INTO organizations (id, tenant_id, name) VALUES ('org', 'tenant', 'Operations');
				INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user', 'tenant', 'Sample User', 'user@example.test', 'org', '2026-01-01');
				INSERT INTO roles (id, tenant_id, name, permissions_json, view_scope_kind) VALUES ('role', 'tenant', 'Ask', '["askQuestion"]', 'belongingOrganization');
				INSERT INTO user_role_grants (user_id, tenant_id, role_id) VALUES ('user', 'tenant', 'role');
				INSERT INTO sessions (token_hash, user_id, tenant_id, expires_at_iso) VALUES ('hash:token', 'user', 'tenant', '2027-12-29T00:00:00Z');
			`);
			const { ai } = stubConsultationAi({
				answer: async () => ({
					status: "ok",
					answerable: true,
					answerText: "期限の情報に差があります。",
					citedEvidenceIds: ["high"],
					conflictingEvidenceIds: [["high", "low"]],
				}),
			});
			const { ports, state } = inMemoryQuestionPorts({ ai });
			for (const source of [
				{
					id: "high",
					quote: "申請期限は月末です。",
					current: true,
					official: true,
				},
				{
					id: "low",
					quote: "申請期限は翌月です。",
					current: null,
					official: null,
				},
			]) {
				const trustSource = {
					kind: "document" as const,
					isCurrentVersion: source.current,
					isOfficial: source.official,
				};
				state.referenceSources.set(source.id, {
					passageId: source.id,
					referenceDocumentId: `doc-${source.id}`,
					name: "申請案内",
					organizationId: "org",
					sharedToChildOrganizations: false,
					sequence: 1,
					quote: source.quote,
					trustSource,
				});
				state.candidates.push({
					kind: "referenceDocumentPassage",
					passageId: source.id,
					referenceDocumentId: `doc-${source.id}`,
					name: "申請案内",
					organizationId: "org",
					sharedToChildOrganizations: false,
					parentId: `doc-${source.id}`,
					recordedAt: "2026-12-01T00:00:00Z",
					text: source.quote,
					vector: [1, 0],
					trustSource,
				});
			}
			const insert = ports.questions.insertWithAnswer;
			ports.questions.insertWithAnswer = async (...args) => {
				await insert(...args);
				const stored = state.answers.get(args[0].id);
				if (stored)
					state.answers.set(args[0].id, {
						...stored,
						conflicts: args[4] ?? [],
					});
			};
			const db = createNodeSqliteDatabase(sqlite);
			const app = new Hono();
			app.route(
				"/api",
				createQuestionRoutes({
					users: new D1UserRepository(db),
					sessions: new D1SessionRepository(db),
					invitations: new D1InvitationRepository(db),
					organizations: new D1OrganizationRepository(db),
					roles: new D1RoleRepository(db),
					grants: new D1UserRoleGrantRepository(db),
					tenants: new D1TenantRepository(db),
					auditLogs: new D1TenantAuditLogRepository(db),
					clock: { nowIso: () => "2026-12-29T01:00:00.000Z" },
					newSessionToken: () => "unused",
					newInvitationToken: () => "unused",
					hashToken: async (value) => `hash:${value}`,
					hashPassword: async (value) => value,
					loginRateLimits: { disabledForLocalDevelopment: true },
					verifyPassword: async () => false,
					ai,
					newId: () => "usage",
					questionRepositories: {
						questions: ports.questions,
						evidence: ports.evidence,
					},
				}),
			);
			const response = await app.request(
				"/api/questions/3f2b8c1e-2d4a-4b6e-9a1f-0c7d5e8f9a10",
				{
					method: "PUT",
					headers: {
						cookie: "knowledge_session=token",
						"content-type": "application/json",
					},
					body: JSON.stringify({ text: "申請期限はいつですか？" }),
				},
			);
			expect(response.status).toBe(201);
			const body = await response.json();
			expect(body.conflicts).toEqual([
				{
					first: expect.objectContaining({
						quote: "申請期限は月末です。",
						trust: expect.objectContaining({ level: "high" }),
					}),
					second: expect.objectContaining({
						quote: "申請期限は翌月です。",
						trust: expect.objectContaining({ level: "low" }),
					}),
				},
			]);
		} finally {
			sqlite.close();
		}
	});
});

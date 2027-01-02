import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import type { Organization } from "../../../domain/entity/Organization";
import type { Role } from "../../../domain/entity/Role";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";
import { D1ConsultationRepository } from "../../repository/consultationRepository";
import { D1ReferenceDocumentRepository } from "../../repository/referenceDocumentRepository";
import { D1InvitationRepository } from "../../repository/d1/D1InvitationRepository";
import { D1OrganizationRepository } from "../../repository/d1/D1OrganizationRepository";
import { D1RoleRepository } from "../../repository/d1/D1RoleRepository";
import { D1SessionRepository } from "../../repository/d1/D1SessionRepository";
import { D1TenantAuditLogRepository } from "../../repository/d1/D1TenantAuditLogRepository";
import { D1TenantRepository } from "../../repository/d1/D1TenantRepository";
import { D1UserRepository } from "../../repository/d1/D1UserRepository";
import { D1UserRoleGrantRepository } from "../../repository/d1/D1UserRoleGrantRepository";
import { createNodeSqliteDatabase } from "../../repository/d1/nodeSqliteDatabase";
import { FixtureConsultationAi } from "../../ai/FixtureConsultationAi";
import { createHomeRoutes } from "./homeRoutes";
import {
	createConsultationRoutes,
	type ConsultationRouteDeps,
} from "./consultationRoutes";
import type { KnowledgeDeps } from "./restTypes";

const migration = (name: string) =>
	readFileSync(
		fileURLToPath(new URL(`../../../../migrations/${name}`, import.meta.url)),
		"utf8",
	);

export const HARNESS_NOW = "2026-12-28T00:00:00.000Z";

export const ids = {
	tenant: "tenant-sample-kintai",
	otherTenant: "tenant-other",
	head: "org-head",
	headDesk: "org-head-desk",
	west: "org-west",
	owner: "user-owner",
	aoki: "user-aoki",
	nishimura: "user-nishimura",
	mita: "user-mita",
	ownerRole: "role-owner",
	recordRole: "role-record",
	reviewRole: "role-review",
	viewRole: "role-view",
	notice: "notice-1",
	document: "doc-estimate",
};

export const sessionTokens = {
	owner: "token-owner",
	aoki: "token-aoki",
	nishimura: "token-nishimura",
	mita: "token-mita",
};

export function createConsultationAppHarness() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(migration("0001_foundation.sql"));
	sqlite.exec(migration("0002_consultation.sql"));
	sqlite.exec(migration("0003_permission_keys.sql"));
	sqlite.exec(migration("0004_user_last_login.sql"));
	sqlite.exec(migration("0005_evidence_provenance.sql"));
	sqlite.exec(migration("0006_reference_document_kind.sql"));
	sqlite.exec(migration("0007_question_evidence_conflicts.sql"));
	sqlite.exec(migration("0008_passage_addressee_participant.sql"));
	const db = createNodeSqliteDatabase(sqlite);
	let counter = 0;
	const deps: KnowledgeDeps & ConsultationRouteDeps = {
		users: new D1UserRepository(db),
		sessions: new D1SessionRepository(db),
		invitations: new D1InvitationRepository(db),
		organizations: new D1OrganizationRepository(db),
		roles: new D1RoleRepository(db),
		grants: new D1UserRoleGrantRepository(db),
		tenants: new D1TenantRepository(db),
		auditLogs: new D1TenantAuditLogRepository(db),
		referenceDocuments: new D1ReferenceDocumentRepository(db),
		clock: { nowIso: () => HARNESS_NOW },
		loginRateLimits: { disabledForLocalDevelopment: true },
		newSessionToken: () => "unused",
		newInvitationToken: () => "unused",
		hashToken: async (value: string) => `hash:${value}`,
		hashPassword: async (value: string) => `password:${value}`,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `password:${value}`,
		consultation: new D1ConsultationRepository(db),
		ai: new FixtureConsultationAi(),
		newId: () => `generated-${++counter}`,
	};

	const app = new Hono();
	app.route("/api", createHomeRoutes(deps));
	app.route("/api", createConsultationRoutes(deps));

	const tenant: Tenant = {
		id: ids.tenant,
		slug: "sample-kintai",
		companyName: "勤怠サービス",
		industry: null,
		retentionDays: 1095,
		status: "active",
	};
	const organizations: Organization[] = [
		{ id: ids.head, tenantId: ids.tenant, name: "本社", parentId: null },
		{
			id: ids.headDesk,
			tenantId: ids.tenant,
			name: "本社 相談部",
			parentId: ids.head,
		},
		{ id: ids.west, tenantId: ids.tenant, name: "西支店", parentId: null },
	];
	const roles: Role[] = [
		{
			id: ids.ownerRole,
			tenantId: ids.tenant,
			name: "Owner",
			fixed: "owner",
			permissions: [],
			viewScope: { kind: "wholeTenant" },
		},
		{
			id: ids.recordRole,
			tenantId: ids.tenant,
			name: "相談担当",
			fixed: null,
			permissions: ["recordConsultation", "askQuestion"],
			viewScope: { kind: "belongingOrganization" },
		},
		{
			id: ids.reviewRole,
			tenantId: ids.tenant,
			name: "確認担当",
			fixed: null,
			permissions: ["recordConsultation", "reviewConsultation", "askQuestion"],
			viewScope: { kind: "belongingOrganization" },
		},
		{
			id: ids.viewRole,
			tenantId: ids.tenant,
			name: "閲覧のみ",
			fixed: null,
			permissions: ["askQuestion"],
			viewScope: { kind: "belongingOrganization" },
		},
	];
	const users: User[] = [
		{
			id: ids.owner,
			tenantId: ids.tenant,
			name: "例 太郎",
			email: "owner@example.com",
			organizationId: ids.head,
			status: "active",
			passwordHash: null,
			lastLoginAtIso: null,
		},
		{
			id: ids.aoki,
			tenantId: ids.tenant,
			name: "青木",
			email: "aoki@example.com",
			organizationId: ids.headDesk,
			status: "active",
			passwordHash: null,
			lastLoginAtIso: null,
		},
		{
			id: ids.nishimura,
			tenantId: ids.tenant,
			name: "西村",
			email: "nishimura@example.com",
			organizationId: ids.west,
			status: "active",
			passwordHash: null,
			lastLoginAtIso: null,
		},
		{
			id: ids.mita,
			tenantId: ids.tenant,
			name: "三田",
			email: "mita@example.com",
			organizationId: ids.west,
			status: "active",
			passwordHash: null,
			lastLoginAtIso: null,
		},
	];
	const grants = [
		{ userId: ids.owner, roleId: ids.ownerRole },
		{ userId: ids.aoki, roleId: ids.recordRole },
		{ userId: ids.nishimura, roleId: ids.reviewRole },
		{ userId: ids.mita, roleId: ids.viewRole },
	];

	const seed = async () => {
		await new D1TenantRepository(db).save(tenant);
		await new D1OrganizationRepository(db).replaceAllByTenant(
			ids.tenant,
			organizations,
		);
		for (const role of roles) await new D1RoleRepository(db).save(role);
		for (const user of users) await new D1UserRepository(db).save(user);
		for (const grant of grants)
			await new D1UserRoleGrantRepository(db).replaceByUser(grant.userId, [
				grant,
			]);
		sqlite
			.prepare(
				"INSERT INTO privacy_notice_versions (id, tenant_id, version, items_json, created_by_user_id, created_at) VALUES (?, ?, 1, ?, ?, ?)",
			)
			.run(
				ids.notice,
				ids.tenant,
				JSON.stringify([{ label: "記録するもの", value: "画面・室内の音声" }]),
				ids.owner,
				HARNESS_NOW,
			);
		sqlite
			.prepare(
				"INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, shared_to_child_organizations, status, content_type, created_by_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'estimate', 1, 'valid', 'text/plain', ?, ?, ?)",
			)
			.run(
				ids.document,
				ids.tenant,
				ids.head,
				"勤怠クラウド料金案内",
				ids.owner,
				HARNESS_NOW,
				HARNESS_NOW,
			);
		for (const [userId, token] of [
			[ids.owner, sessionTokens.owner],
			[ids.aoki, sessionTokens.aoki],
			[ids.nishimura, sessionTokens.nishimura],
			[ids.mita, sessionTokens.mita],
		] as const)
			await new D1SessionRepository(db).save({
				tokenHash: `hash:${token}`,
				userId,
				tenantId: ids.tenant,
				expiresAtIso: "2027-12-28T00:00:00.000Z",
			});
	};

	const request = (
		path: string,
		init: { method?: string; token?: string; body?: unknown } = {},
	) =>
		app.request(`/api${path}`, {
			method: init.method ?? "GET",
			headers: {
				...(init.token ? { cookie: `knowledge_session=${init.token}` } : {}),
				...(init.body !== undefined
					? { "content-type": "application/json" }
					: {}),
			},
			body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
		});

	return { sqlite, db, deps, request, seed };
}

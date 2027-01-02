import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Role, RoleViewScope } from "../../../domain/entity/Role";
import { D1InvitationRepository } from "./D1InvitationRepository";
import { D1OrganizationRepository } from "./D1OrganizationRepository";
import { D1RoleRepository } from "./D1RoleRepository";
import { D1SessionRepository } from "./D1SessionRepository";
import { D1TenantRepository } from "./D1TenantRepository";
import { D1UserRepository } from "./D1UserRepository";
import { D1UserRoleGrantRepository } from "./D1UserRoleGrantRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

const migration = (name: string) =>
	readFileSync(
		fileURLToPath(new URL(`../../../../migrations/${name}`, import.meta.url)),
		"utf8",
	);

function openDatabase() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(migration("0001_foundation.sql"));
	sqlite.exec(migration("0002_consultation.sql"));
	sqlite.exec(migration("0004_user_last_login.sql"));
	sqlite.exec(migration("0005_evidence_provenance.sql"));
	sqlite.exec(migration("0010_invitation_revocation.sql"));
	return createNodeSqliteDatabase(sqlite);
}

const byId = (left: { id: string }, right: { id: string }) =>
	left.id.localeCompare(right.id);

const tenant = {
	id: "tenant-sample-kintai",
	slug: "sample-kintai",
	companyName: "勤怠サービス",
	industry: "事務",
	retentionDays: 365,
	minimumExperienceYears: 3,
	status: "active" as const,
};

describe("0001_foundation schema with the D1 repositories", () => {
	it("stores the tenant retention period in the column that sets consultation deletion", async () => {
		const db = openDatabase();
		await new D1TenantRepository(db).save(tenant);
		await expect(
			db
				.prepare(
					"SELECT consultation_retention_days AS days FROM tenants WHERE id = ?",
				)
				.bind(tenant.id)
				.first<{ days: number }>(),
		).resolves.toEqual({ days: 365 });
	});

	it("round-trips a tenant and its organizations", async () => {
		const db = openDatabase();
		await new D1TenantRepository(db).save(tenant);
		await expect(
			new D1TenantRepository(db).findBySlug("sample-kintai"),
		).resolves.toEqual(tenant);
		await expect(
			new D1TenantRepository(db).findBySlug("other"),
		).resolves.toBeNull();
		const organizations = new D1OrganizationRepository(db);
		const rows = [
			{
				id: "org-root",
				tenantId: tenant.id,
				name: "勤怠サービス",
				parentId: null,
			},
			{
				id: "org-care",
				tenantId: tenant.id,
				name: "業務支援部",
				parentId: "org-root",
			},
		];
		await organizations.replaceAllByTenant(tenant.id, rows);
		const listed = await organizations.listByTenant(tenant.id);
		expect([...listed].sort(byId)).toEqual([...rows].sort(byId));
	});

	it("round-trips every role view scope kind", async () => {
		const db = openDatabase();
		await new D1TenantRepository(db).save(tenant);
		const roles = new D1RoleRepository(db);
		const scopes: RoleViewScope[] = [
			{ kind: "ownConsultations" },
			{ kind: "belongingOrganization" },
			{
				kind: "selectedOrganizations",
				organizationIds: ["org-care"],
				includeChildren: true,
			},
			{ kind: "wholeTenant" },
		];
		const saved: Role[] = scopes.map((viewScope, index) => ({
			id: `role-${index}`,
			tenantId: tenant.id,
			name: `role ${index}`,
			fixed: null,
			permissions: ["askQuestion"],
			viewScope,
		}));
		for (const role of saved) await roles.save(role);
		await expect(roles.listByTenant(tenant.id)).resolves.toEqual(saved);
	});

	it("round-trips users, role grants, invitations and sessions", async () => {
		const db = openDatabase();
		await new D1TenantRepository(db).save(tenant);
		await new D1OrganizationRepository(db).replaceAllByTenant(tenant.id, [
			{
				id: "org-root",
				tenantId: tenant.id,
				name: "勤怠サービス",
				parentId: null,
			},
		]);
		await new D1RoleRepository(db).save({
			id: "role-owner",
			tenantId: tenant.id,
			name: "Owner",
			fixed: "owner",
			permissions: ["manageTenantSettings"],
			viewScope: { kind: "wholeTenant" },
		});
		const user = {
			id: "user-1",
			tenantId: tenant.id,
			name: "例 太郎",
			email: "owner@example.com",
			organizationId: "org-root",
			status: "active" as const,
			passwordHash: "hash",
			lastLoginAtIso: null,
			position: null,
			experienceStartYear: null,
		};
		await new D1UserRepository(db).save(user);
		await expect(
			new D1UserRepository(db).findByTenantAndEmail(
				tenant.id,
				"owner@example.com",
			),
		).resolves.toEqual(user);
		const grants = new D1UserRoleGrantRepository(db);
		await grants.replaceByUser(user.id, [
			{ userId: user.id, roleId: "role-owner" },
		]);
		await expect(grants.listByUser(user.id)).resolves.toEqual([
			{ userId: user.id, roleId: "role-owner" },
		]);
		const invitations = new D1InvitationRepository(db);
		const invitation = {
			tokenHash: "token-hash",
			tenantId: tenant.id,
			email: "staff@example.com",
			roleIds: ["role-owner"],
			expiresAtIso: "2026-12-31T00:00:00.000Z",
			acceptedAtIso: null,
		};
		await invitations.save(invitation);
		await expect(
			invitations.findByTokenHash("token-hash"),
		).resolves.toMatchObject({
			email: "staff@example.com",
			roleIds: ["role-owner"],
		});
		const sessions = new D1SessionRepository(db);
		await sessions.save({
			tokenHash: "session-hash",
			userId: user.id,
			tenantId: tenant.id,
			expiresAtIso: "2026-12-31T00:00:00.000Z",
		});
		await expect(
			sessions.findByTokenHash("session-hash"),
		).resolves.toMatchObject({
			userId: user.id,
		});
	});
	it("keeps the last login time of each user and reads it back", async () => {
		const db = openDatabase();
		await new D1TenantRepository(db).save(tenant);
		const users = new D1UserRepository(db);
		const user = {
			id: "user-hanako",
			tenantId: tenant.id,
			name: "花子",
			email: "hanako@example.com",
			organizationId: null,
			status: "active" as const,
			passwordHash: "hash:hanako",
			lastLoginAtIso: null,
			position: null,
			experienceStartYear: null,
		};
		await users.save(user);
		await users.recordLastLogin("user-hanako", "2027-01-27T00:14:00.000Z");
		await expect(users.findById("user-hanako")).resolves.toEqual({
			...user,
			lastLoginAtIso: "2027-01-27T00:14:00.000Z",
		});
	});
	it("counts the organizations, users and unpurged consultations of a tenant", async () => {
		const db = openDatabase();
		await new D1TenantRepository(db).save(tenant);
		await new D1OrganizationRepository(db).replaceAllByTenant(tenant.id, [
			{ id: "org-root", tenantId: tenant.id, name: "本社", parentId: null },
			{
				id: "org-care",
				tenantId: tenant.id,
				name: "相談部",
				parentId: "org-root",
			},
		]);
		const users = new D1UserRepository(db);
		for (const id of ["user-a", "user-b", "user-c"])
			await users.save({
				id,
				tenantId: tenant.id,
				name: id,
				email: `${id}@example.com`,
				organizationId: null,
				status: "active",
				passwordHash: null,
				lastLoginAtIso: null,
				position: null,
				experienceStartYear: null,
			});
		const insertConsultation = (id: string, purgedAt: string | null) =>
			db
				.prepare(
					`INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, purged_at)
					 VALUES (?, ?, 'org-root', 'user-a', '相談', '2027-01-04T01:00:00.000Z', 'registered', 'user-a', '2027-01-04T00:00:00.000Z', '2030-01-04T00:00:00.000Z', ?)`,
				)
				.bind(id, tenant.id, purgedAt)
				.run();
		await insertConsultation("consultation-1", null);
		await insertConsultation("consultation-2", null);
		await insertConsultation("consultation-purged", "2028-01-04T00:00:00.000Z");
		await expect(
			new D1TenantRepository(db).findUsageBySlug("sample-kintai"),
		).resolves.toEqual({
			createdAtIso: expect.any(String),
			organizationCount: 2,
			userCount: 3,
			consultationCount: 2,
		});
		await expect(
			new D1TenantRepository(db).findUsageBySlug("other"),
		).resolves.toBeNull();
	});
});

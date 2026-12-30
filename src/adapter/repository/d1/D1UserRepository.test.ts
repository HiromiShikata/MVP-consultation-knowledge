import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import { describe, expect, it } from "vitest";
import { D1UserRepository } from "./D1UserRepository";
import { FakeD1Database } from "./fakeD1";

describe("D1UserRepository", () => {
	it("maps a row to a User and scopes tenant queries", async () => {
		const db = new FakeD1Database({
			users: [
				{
					id: "u-a",
					tenant_id: "tenant-a",
					name: "A",
					email: "owner@example.com",
					organization_id: null,
					status: "active",
					password_hash: "hash:a",
				},
				{
					id: "u-b",
					tenant_id: "tenant-b",
					name: "B",
					email: "staff@example.com",
					organization_id: "org-b",
					status: "active",
					password_hash: null,
				},
			],
		});
		const repository = new D1UserRepository(db);
		await expect(
			repository.findByTenantAndEmail("tenant-b", "staff@example.com"),
		).resolves.toEqual({
			id: "u-b",
			tenantId: "tenant-b",
			name: "B",
			email: "staff@example.com",
			organizationId: "org-b",
			status: "active",
			passwordHash: null,
			lastLoginAtIso: null,
			position: null,
			experienceStartYear: null,
		});
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-b");
		await expect(
			repository.findAllByEmail("owner@example.com"),
		).resolves.toHaveLength(1);
		const emailCall = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(emailCall.sql).toMatch(/email/i);
		expect(emailCall.args).toContain("owner@example.com");
		await expect(repository.listByTenant("tenant-b")).resolves.toEqual([
			{
				id: "u-b",
				tenantId: "tenant-b",
				name: "B",
				email: "staff@example.com",
				organizationId: "org-b",
				status: "active",
				passwordHash: null,
				lastLoginAtIso: null,
				position: null,
				experienceStartYear: null,
			},
		]);
		expect(await repository.findById("u-a")).toEqual({
			id: "u-a",
			tenantId: "tenant-a",
			name: "A",
			email: "owner@example.com",
			organizationId: null,
			status: "active",
			passwordHash: "hash:a",
			lastLoginAtIso: null,
			position: null,
			experienceStartYear: null,
		});
	});
});

describe("D1 user profile persistence", () => {
	it("round-trips both fields on create, update and clearing to null", async () => {
		const sqlite = new DatabaseSync(":memory:");
		for (const name of [
			"0001_foundation.sql",
			"0002_consultation.sql",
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
		sqlite.exec(
			"INSERT INTO tenants (id, slug, company_name, status, created_at) VALUES ('tenant-a', 'tenant-a', 'Tenant', 'active', '2026-01-01')",
		);
		const users = new D1UserRepository(createNodeSqliteDatabase(sqlite));
		const user = {
			id: "u-a",
			tenantId: "tenant-a",
			name: "A",
			email: "a@example.com",
			organizationId: null,
			status: "active" as const,
			passwordHash: null,
			lastLoginAtIso: null,
			position: "主任",
			experienceStartYear: 2020,
		};
		await users.save(user);
		expect(await users.findById(user.id)).toMatchObject({
			position: "主任",
			experienceStartYear: 2020,
		});
		await users.save({ ...user, position: "課長", experienceStartYear: 2018 });
		expect(await users.findById(user.id)).toMatchObject({
			position: "課長",
			experienceStartYear: 2018,
		});
		await users.save({ ...user, position: null, experienceStartYear: null });
		expect(await users.findById(user.id)).toMatchObject({
			position: null,
			experienceStartYear: null,
		});
		sqlite.close();
	});
});

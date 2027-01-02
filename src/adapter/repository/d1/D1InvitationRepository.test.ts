import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { D1InvitationRepository } from "./D1InvitationRepository";
import { FakeD1Database } from "./fakeD1";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

const migration = (name: string) =>
	readFileSync(
		fileURLToPath(new URL(`../../../../migrations/${name}`, import.meta.url)),
		"utf8",
	);

const invitation = {
	tokenHash: "hash-a",
	tenantId: "tenant-a",
	email: "staff@example.com",
	roleIds: ["role-a"],
	expiresAtIso: "2026-01-02T00:00:00.000Z",
	acceptedAtIso: null,
};

describe("D1InvitationRepository", () => {
	it("maps an invitation row and scopes token lookup", async () => {
		const db = new FakeD1Database({
			invitations: [
				{
					token_hash: "hash-a",
					tenant_id: "tenant-a",
					email: "staff@example.com",
					role_ids_json: '["role-a"]',
					expires_at_iso: "2026-01-02T00:00:00.000Z",
					accepted_at_iso: null,
					revoked_at_iso: null,
				},
				{
					token_hash: "hash-b",
					tenant_id: "tenant-a",
					email: "staff@example.com",
					role_ids_json: "[]",
					expires_at_iso: "2026-01-02T00:00:00.000Z",
					accepted_at_iso: null,
					revoked_at_iso: "2026-01-01T00:30:00.000Z",
				},
			],
		});
		const repository = new D1InvitationRepository(db);
		await expect(repository.findByTokenHash("hash-a")).resolves.toEqual({
			tokenHash: "hash-a",
			tenantId: "tenant-a",
			email: "staff@example.com",
			roleIds: ["role-a"],
			expiresAtIso: "2026-01-02T00:00:00.000Z",
			acceptedAtIso: null,
			revokedAtIso: null,
		});
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-a");
	});
	it("lists the invitations of one email in one tenant with their revocation time", async () => {
		const db = new FakeD1Database({
			invitations: [
				{
					token_hash: "hash-b",
					tenant_id: "tenant-a",
					email: "staff@example.com",
					role_ids_json: "[]",
					expires_at_iso: "2026-01-02T00:00:00.000Z",
					accepted_at_iso: null,
					revoked_at_iso: "2026-01-01T00:30:00.000Z",
				},
			],
		});
		const repository = new D1InvitationRepository(db);
		await expect(
			repository.listByTenantAndEmail("tenant-a", "staff@example.com"),
		).resolves.toEqual([
			expect.objectContaining({
				tokenHash: "hash-b",
				revokedAtIso: "2026-01-01T00:30:00.000Z",
			}),
		]);
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.args).toEqual(["tenant-a", "staff@example.com"]);
	});

	it("claims an unaccepted invitation once and refuses every later claim", async () => {
		const sqlite = new DatabaseSync(":memory:");
		sqlite.exec(migration("0001_foundation.sql"));
		sqlite.exec(migration("0010_invitation_revocation.sql"));
		const repository = new D1InvitationRepository(
			createNodeSqliteDatabase(sqlite),
		);
		await repository.save(invitation);

		await expect(
			repository.claimAcceptance("hash-a", "2026-01-01T01:00:00.000Z"),
		).resolves.toBe(true);
		await expect(
			repository.claimAcceptance("hash-a", "2026-01-01T02:00:00.000Z"),
		).resolves.toBe(false);
		await expect(repository.findByTokenHash("hash-a")).resolves.toEqual({
			...invitation,
			acceptedAtIso: "2026-01-01T01:00:00.000Z",
			revokedAtIso: null,
		});
	});

	it("lets a released claim be taken again", async () => {
		const sqlite = new DatabaseSync(":memory:");
		sqlite.exec(migration("0001_foundation.sql"));
		sqlite.exec(migration("0010_invitation_revocation.sql"));
		const repository = new D1InvitationRepository(
			createNodeSqliteDatabase(sqlite),
		);
		await repository.save(invitation);
		await expect(
			repository.claimAcceptance("hash-a", "2026-01-01T01:00:00.000Z"),
		).resolves.toBe(true);

		await repository.releaseAcceptance("hash-a");

		await expect(repository.findByTokenHash("hash-a")).resolves.toEqual({
			...invitation,
			revokedAtIso: null,
		});
		await expect(
			repository.claimAcceptance("hash-a", "2026-01-01T02:00:00.000Z"),
		).resolves.toBe(true);
	});

	it("reports no claim for an unknown token", async () => {
		const sqlite = new DatabaseSync(":memory:");
		sqlite.exec(migration("0001_foundation.sql"));
		sqlite.exec(migration("0010_invitation_revocation.sql"));
		const repository = new D1InvitationRepository(
			createNodeSqliteDatabase(sqlite),
		);
		await expect(
			repository.claimAcceptance("missing", "2026-01-01T01:00:00.000Z"),
		).resolves.toBe(false);
	});
});

import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deletionScheduledAtIsoOf } from "../../../domain/entity/TenantDataTable";
import { TenantDataPurge } from "../../../domain/usecase/TenantDataPurge";
import { FixedClock } from "../../../domain/usecase/testDoubles";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import { D1TenantDataRepository } from "./D1TenantDataRepository";

const NOW_ISO = "2027-04-01T00:00:00.000Z";
const ENDED_AT_ISO = "2027-01-01T00:00:00.000Z";

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const file of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((name) => name.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", file), "utf8"),
		);
	return database;
};

const seedTenant = (
	database: DatabaseSync,
	tenantId: string,
	deletionScheduledAtIso: string,
	email: string,
) => {
	database
		.prepare(
			"INSERT INTO tenants (id, company_name, slug, created_at) VALUES (?, 'company', ?, '2026-01-01T00:00:00.000Z')",
		)
		.run(tenantId, tenantId);
	database
		.prepare(
			"INSERT INTO tenant_contracts (tenant_id, plan_id, status, deletion_scheduled_at_iso, revision) VALUES (?, 'standard', 'ended', ?, 0)",
		)
		.run(tenantId, deletionScheduledAtIso);
	database
		.prepare(
			"INSERT INTO organizations (id, tenant_id, name) VALUES (?, ?, 'org')",
		)
		.run(`${tenantId}-org`, tenantId);
	database
		.prepare(
			"INSERT INTO users (id, tenant_id, name, email, password_hash, status, organization_id, created_at) VALUES (?, ?, 'user', ?, 'hash', 'active', ?, '2026-01-01T00:00:00.000Z')",
		)
		.run(`${tenantId}-user`, tenantId, email, `${tenantId}-org`);
	database
		.prepare(
			"INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, planned_microphone, planned_capture_source, status, created_by_user_id, created_at, retention_until_at) VALUES (?, ?, ?, ?, 'c', '2026-01-01', 'builtin', 'fullScreen', 'registered', ?, '2026-01-01', '2027-12-31')",
		)
		.run(
			`${tenantId}-consultation`,
			tenantId,
			`${tenantId}-org`,
			`${tenantId}-user`,
			`${tenantId}-user`,
		);
	database
		.prepare(
			"INSERT INTO consultation_recordings (id, consultation_id, source, status, microphone, capture_source, started_at, last_received_at) VALUES (?, ?, 'live', 'recording', 'builtin', 'fullScreen', '2026-01-01', '2026-01-01')",
		)
		.run(`${tenantId}-recording`, `${tenantId}-consultation`);
	database
		.prepare(
			"INSERT INTO consultation_recording_chunks (recording_id, sequence, byte_size, sha256, object_key) VALUES (?, 1, 44, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', ?)",
		)
		.run(`${tenantId}-recording`, `${tenantId}/chunk-1`);
	database
		.prepare(
			"INSERT INTO user_email_verifications (id, email, code_hash, expires_at_iso, last_sent_at_iso, failed_attempt_count, signed_up_at_iso) VALUES (?, ?, 'h', '2027-12-31', '2026-01-01', 0, '2026-01-01')",
		)
		.run(`${tenantId}-verification`, email);
};

const countRows = (database: DatabaseSync, table: string, tenantId: string) =>
	(
		database
			.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE tenant_id = ?`)
			.get(tenantId) as { count: number }
	).count;

const purgeDeps = (database: DatabaseSync, nowIso: string) => {
	const deleted: string[] = [];
	return {
		deleted,
		run: () =>
			TenantDataPurge({
				tenantData: new D1TenantDataRepository(
					createNodeSqliteDatabase(database),
				),
				objects: {
					delete: async (key: string) => {
						deleted.push(key);
					},
				},
				clock: new FixedClock(nowIso),
			}),
	};
};

describe("D1TenantDataRepository and TenantDataPurge", () => {
	it("purges a tenant exactly at the 90th day and keeps a tenant one millisecond before it", async () => {
		const database = createDatabase();
		seedTenant(
			database,
			"due",
			deletionScheduledAtIsoOf(ENDED_AT_ISO),
			"due@example.com",
		);
		seedTenant(
			database,
			"not-yet",
			new Date(
				Date.parse(deletionScheduledAtIsoOf(ENDED_AT_ISO)) + 1,
			).toISOString(),
			"not-yet@example.com",
		);
		const purge = purgeDeps(database, NOW_ISO);
		const result = await purge.run();
		expect(result.purgedTenantIds).toEqual(["due"]);
		expect(countRows(database, "users", "due")).toBe(0);
		expect(countRows(database, "users", "not-yet")).toBe(1);
		expect(countRows(database, "organizations", "not-yet")).toBe(1);
		expect(purge.deleted).toEqual(["due/chunk-1"]);
	});

	it("deletes the rows of the purged tenant only, and its rows that link through another table", async () => {
		const database = createDatabase();
		seedTenant(
			database,
			"due",
			deletionScheduledAtIsoOf(ENDED_AT_ISO),
			"shared@example.com",
		);
		seedTenant(
			database,
			"other",
			"2099-01-01T00:00:00.000Z",
			"shared@example.com",
		);
		const purge = purgeDeps(database, NOW_ISO);
		await purge.run();
		expect(countRows(database, "consultations", "due")).toBe(0);
		expect(countRows(database, "consultations", "other")).toBe(1);
		expect(countRows(database, "users", "other")).toBe(1);
		expect(
			(
				database
					.prepare(
						"SELECT COUNT(*) AS count FROM consultation_recording_chunks WHERE recording_id = 'other-recording'",
					)
					.get() as { count: number }
			).count,
		).toBe(1);
		expect(
			(
				database
					.prepare("SELECT COUNT(*) AS count FROM user_email_verifications")
					.get() as { count: number }
			).count,
		).toBe(2);
	});

	it("removes the e-mail verification of a purged user only when no other tenant holds the address", async () => {
		const database = createDatabase();
		seedTenant(
			database,
			"due",
			deletionScheduledAtIsoOf(ENDED_AT_ISO),
			"only@example.com",
		);
		seedTenant(
			database,
			"other",
			"2099-01-01T00:00:00.000Z",
			"shared@example.com",
		);
		seedTenant(
			database,
			"due-shared",
			deletionScheduledAtIsoOf(ENDED_AT_ISO),
			"shared@example.com",
		);
		await purgeDeps(database, NOW_ISO).run();
		const remaining = (
			database
				.prepare("SELECT email FROM user_email_verifications ORDER BY email")
				.all() as { email: string }[]
		).map((row) => row.email);
		expect(remaining).toEqual(["shared@example.com", "shared@example.com"]);
	});
});

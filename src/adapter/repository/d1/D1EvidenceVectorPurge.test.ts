import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deletionScheduledAtIsoOf } from "../../../domain/entity/TenantDataTable";
import { TenantDataPurge } from "../../../domain/usecase/TenantDataPurge";
import type {
	EvidenceVectorIndex,
	EvidenceVectorRecord,
} from "../../../domain/usecase/evidenceVectorIndex";
import { FixedClock } from "../../../domain/usecase/testDoubles";
import { InMemoryEvidenceVectorIndex } from "../../vectorize/InMemoryEvidenceVectorIndex";
import { D1EvidenceVectorSync } from "./D1EvidenceVectorSync";
import { D1TenantDataRepository } from "./D1TenantDataRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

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
	contract: { status: "ended" | "active" },
) => {
	database
		.prepare(
			"INSERT INTO tenants (id, company_name, slug, created_at) VALUES (?, ?, ?, '2026-01-01T00:00:00.000Z')",
		)
		.run(tenantId, tenantId, tenantId);
	database
		.prepare(
			"INSERT INTO tenant_contracts (tenant_id, plan_id, status, deletion_scheduled_at_iso, revision) VALUES (?, 'standard', ?, ?, 0)",
		)
		.run(
			tenantId,
			contract.status,
			contract.status === "ended"
				? deletionScheduledAtIsoOf(ENDED_AT_ISO)
				: null,
		);
	database
		.prepare(
			"INSERT INTO organizations (id, tenant_id, name) VALUES (?, ?, 'org')",
		)
		.run(`${tenantId}-org`, tenantId);
	database
		.prepare(
			"INSERT INTO users (id, tenant_id, name, email, password_hash, status, organization_id, created_at) VALUES (?, ?, 'user', ?, 'hash', 'active', ?, '2026-01-01T00:00:00.000Z')",
		)
		.run(
			`${tenantId}-user`,
			tenantId,
			`${tenantId}@example.test`,
			`${tenantId}-org`,
		);
	database
		.prepare(
			"INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, planned_microphone, planned_capture_source, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id) VALUES (?, ?, ?, ?, 'consultation', '2026-01-01', 'builtin', 'fullScreen', 'confirmed', ?, '2026-01-01', '2027-12-31', '2026-01-02', ?)",
		)
		.run(
			`${tenantId}-consultation`,
			tenantId,
			`${tenantId}-org`,
			`${tenantId}-user`,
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
			"INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id) VALUES (?, ?, ?, 1, 0, 1000, 'evidence', 'evidence', NULL, NULL)",
		)
		.run(
			`${tenantId}-passage-1`,
			`${tenantId}-consultation`,
			`${tenantId}-recording`,
		);
	database
		.prepare(
			"INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES (?, ?, 'model', '[1, 0]')",
		)
		.run(`${tenantId}-passage-1`, `${tenantId}-consultation`);
};

const seedDatabase = () => {
	const database = createDatabase();
	seedTenant(database, "tenant-a", { status: "ended" });
	seedTenant(database, "tenant-b", { status: "active" });
	return database;
};

const createPurge = (database: DatabaseSync, index: EvidenceVectorIndex) =>
	TenantDataPurge({
		tenantData: new D1TenantDataRepository(createNodeSqliteDatabase(database)),
		objects: { delete: async () => {} },
		clock: new FixedClock(NOW_ISO),
		evidenceVectors: index,
	});

const count = (database: DatabaseSync, sql: string, tenantId: string) =>
	(database.prepare(sql).get(tenantId) as { count: number }).count;

const populateIndex = async (
	database: DatabaseSync,
	index: InMemoryEvidenceVectorIndex,
) => {
	const sync = new D1EvidenceVectorSync(
		createNodeSqliteDatabase(database),
		index,
	);
	await sync.runUntilCaughtUp(20);
	return sync;
};

describe("TenantDataPurge and D1EvidenceVectorSync", () => {
	it("after the purge of one company, the index holds no vector of that company and keeps every vector of the other company", async () => {
		const database = seedDatabase();
		const index = new InMemoryEvidenceVectorIndex();
		try {
			await populateIndex(database, index);
			await createPurge(database, index);

			expect(
				[...index.records.values()].some(
					(record) => record.namespace === "tenant-a",
				),
			).toBe(false);
			expect(
				[...index.records.values()].filter(
					(record) => record.namespace === "tenant-b",
				),
			).toEqual([
				expect.objectContaining({
					id: "tenant-b-passage-1",
					namespace: "tenant-b",
				}),
			]);
		} finally {
			database.close();
		}
	});

	it("removes the company's D1 rows and outbox rows only after the vectors are gone", async () => {
		const database = seedDatabase();
		const index = new InMemoryEvidenceVectorIndex();
		const deleteObserved = { rowsStillPresent: false };
		const observingIndex: EvidenceVectorIndex = {
			upsert: (records: EvidenceVectorRecord[]) => index.upsert(records),
			deleteByIds: async (namespace: string, ids: string[]) => {
				deleteObserved.rowsStillPresent =
					count(
						database,
						"SELECT COUNT(*) AS count FROM consultations WHERE tenant_id = ?",
						namespace,
					) > 0;
				await index.deleteByIds(namespace, ids);
			},
			query: (input) => index.query(input),
		};
		try {
			await populateIndex(database, index);
			await createPurge(database, observingIndex);

			expect(deleteObserved.rowsStillPresent).toBe(true);
			expect(
				count(
					database,
					"SELECT COUNT(*) AS count FROM consultations WHERE tenant_id = ?",
					"tenant-a",
				),
			).toBe(0);
			expect(
				count(
					database,
					"SELECT COUNT(*) AS count FROM consultation_passage_embeddings WHERE consultation_id = ?",
					"tenant-a-consultation",
				),
			).toBe(0);
			expect(
				count(
					database,
					"SELECT COUNT(*) AS count FROM evidence_vector_outbox WHERE tenant_id = ?",
					"tenant-a",
				),
			).toBe(0);
			expect(index.records.has("tenant-a-passage-1")).toBe(false);
		} finally {
			database.close();
		}
	});

	it("when the index fails, keeps the company's rows and outbox rows, and a later purge completes", async () => {
		const database = seedDatabase();
		const index = new InMemoryEvidenceVectorIndex();
		try {
			await populateIndex(database, index);
			let failTenantDelete = true;
			const failingIndex: EvidenceVectorIndex = {
				upsert: (records: EvidenceVectorRecord[]) => index.upsert(records),
				deleteByIds: async (namespace: string, ids: string[]) => {
					if (namespace === "tenant-a" && failTenantDelete) {
						failTenantDelete = false;
						throw new Error("injected vectorize mutation failure");
					}
					await index.deleteByIds(namespace, ids);
				},
				query: (input) => index.query(input),
			};
			await expect(createPurge(database, failingIndex)).rejects.toBeInstanceOf(
				AggregateError,
			);
			expect(
				count(
					database,
					"SELECT COUNT(*) AS count FROM consultations WHERE tenant_id = ?",
					"tenant-a",
				),
			).toBe(1);
			expect(
				count(
					database,
					"SELECT COUNT(*) AS count FROM consultation_passage_embeddings e JOIN consultations c ON c.id = e.consultation_id WHERE c.tenant_id = ?",
					"tenant-a",
				),
			).toBeGreaterThan(0);
			expect(index.records.has("tenant-a-passage-1")).toBe(true);

			expect(
				(await createPurge(database, failingIndex)).purgedTenantIds,
			).toEqual(["tenant-a"]);
			expect(
				count(
					database,
					"SELECT COUNT(*) AS count FROM consultations WHERE tenant_id = ?",
					"tenant-a",
				),
			).toBe(0);
			expect(
				count(
					database,
					"SELECT COUNT(*) AS count FROM evidence_vector_outbox WHERE tenant_id = ?",
					"tenant-a",
				),
			).toBe(0);
		} finally {
			database.close();
		}
	});

	it("a drain with nowIso after the scheduled deletion does not add the company's vectors back, and still adds the other company's", async () => {
		const database = seedDatabase();
		const index = new InMemoryEvidenceVectorIndex();
		try {
			const sync = new D1EvidenceVectorSync(
				createNodeSqliteDatabase(database),
				index,
			);
			const result = await sync.drain(100, NOW_ISO);

			expect(result.failed).toBe(0);
			expect(index.records.has("tenant-a-passage-1")).toBe(false);
			expect(index.records.has("tenant-b-passage-1")).toBe(true);
		} finally {
			database.close();
		}
	});
});

import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deletionScheduledAtIsoOf } from "../../../domain/entity/TenantDataTable";
import { TenantDataPurge } from "../../../domain/usecase/TenantDataPurge";
import type { QuestionCaller } from "../../../domain/usecase/questionPorts";
import { FixedClock } from "../../../domain/usecase/testDoubles";
import { InMemoryEvidenceVectorIndex } from "../../vectorize/InMemoryEvidenceVectorIndex";
import { D1EvidenceCandidateSearch } from "./D1EvidenceCandidateSearch";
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

const seedConsultation = (
	database: DatabaseSync,
	tenantId: string,
	passages: number,
) => {
	database
		.prepare(
			"INSERT INTO tenants (id, company_name, slug, created_at) VALUES (?, ?, ?, '2026-01-01T00:00:00.000Z')",
		)
		.run(tenantId, tenantId, tenantId);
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
			"INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, planned_microphone, planned_capture_source, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id) VALUES (?, ?, ?, ?, 'talk', '2026-01-01', 'builtin', 'fullScreen', 'confirmed', ?, '2026-01-01', '2029-01-01', '2026-01-02', ?)",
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
			`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
			INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id)
			SELECT '${tenantId}-p' || i, '${tenantId}-consultation', '${tenantId}-recording', i, i, i + 1, 'speech', 'speech', NULL, NULL FROM n`,
		)
		.run(passages);
	database
		.prepare(
			`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
			INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json)
			SELECT '${tenantId}-p' || i, '${tenantId}-consultation', 'model', '[1, 0]' FROM n`,
		)
		.run(passages);
};

const seedTenant = (
	database: DatabaseSync,
	tenantId: string,
	status: "ended" | "active",
	passages: number,
) => {
	seedConsultation(database, tenantId, passages);
	database
		.prepare(
			"INSERT INTO tenant_contracts (tenant_id, plan_id, status, deletion_scheduled_at_iso, revision) VALUES (?, 'standard', ?, ?, 0)",
		)
		.run(
			tenantId,
			status,
			status === "ended" ? deletionScheduledAtIsoOf(ENDED_AT_ISO) : null,
		);
};

const outboxCount = (database: DatabaseSync) =>
	(
		database
			.prepare("SELECT count(*) AS count FROM evidence_vector_outbox")
			.get() as { count: number }
	).count;

const vectorOf = (database: DatabaseSync, passageId: string) =>
	(
		database
			.prepare(
				"SELECT vector_json FROM consultation_passage_embeddings WHERE passage_id = ?",
			)
			.get(passageId) as { vector_json: string }
	).vector_json;

const drainAll = async (
	database: DatabaseSync,
	index: InMemoryEvidenceVectorIndex,
) => {
	const sync = new D1EvidenceVectorSync(
		createNodeSqliteDatabase(database),
		index,
	);
	return sync.runUntilCaughtUp(50);
};

describe("evidence vector values moved to the index", () => {
	it("clearing a stored vector does not queue the passage again, while storing a vector does", () => {
		const database = createDatabase();
		seedTenant(database, "tenant-a", "active", 1);
		const before = outboxCount(database);

		database
			.prepare(
				"UPDATE consultation_passage_embeddings SET vector_json = '' WHERE passage_id = ?",
			)
			.run("tenant-a-p1");
		expect(outboxCount(database)).toBe(before);

		database
			.prepare(
				"UPDATE consultation_passage_embeddings SET vector_json = '[0, 1]' WHERE passage_id = ?",
			)
			.run("tenant-a-p1");
		expect(outboxCount(database)).toBe(before + 1);
	});

	it("the drain clears the D1 vector only after the index accepted it, and the index holds the real values", async () => {
		const database = createDatabase();
		seedTenant(database, "tenant-a", "active", 3);
		const index = new InMemoryEvidenceVectorIndex();

		await drainAll(database, index);

		expect(index.records.get("tenant-a-p1")?.values).toEqual([1, 0]);
		expect(vectorOf(database, "tenant-a-p1")).toBe("");
		expect(outboxCount(database)).toBe(0);
	});

	it("a failed index write leaves the D1 vector in place for the next run", async () => {
		const database = createDatabase();
		seedTenant(database, "tenant-a", "active", 2);
		const index = new InMemoryEvidenceVectorIndex();
		index.failNextMutations = 1;

		const sync = new D1EvidenceVectorSync(
			createNodeSqliteDatabase(database),
			index,
		);
		const first = await sync.drain(100);
		expect(first.failed).toBeGreaterThan(0);
		expect(vectorOf(database, "tenant-a-p1")).toBe("[1, 0]");

		await drainAll(database, index);
		expect(vectorOf(database, "tenant-a-p1")).toBe("");
		expect(index.records.get("tenant-a-p1")?.values).toEqual([1, 0]);
	});

	it("a cleared passage that changes state is re-indexed with the values the index already holds, never empty values", async () => {
		const database = createDatabase();
		seedTenant(database, "tenant-a", "active", 1);
		const index = new InMemoryEvidenceVectorIndex();
		await drainAll(database, index);

		database
			.prepare(
				"INSERT INTO users (id, tenant_id, name, email, password_hash, status, organization_id, created_at) VALUES ('tenant-a-user2', 'tenant-a', 'user2', 'user2@example.test', 'hash', 'active', 'tenant-a-org', '2026-01-01T00:00:00.000Z')",
			)
			.run();
		database
			.prepare(
				"UPDATE consultations SET assignee_user_id = 'tenant-a-user2' WHERE id = 'tenant-a-consultation'",
			)
			.run();
		await drainAll(database, index);

		expect(index.records.get("tenant-a-p1")?.values).toEqual([1, 0]);
		expect(index.records.get("tenant-a-p1")?.metadata.kind).toBe(
			"consultationPassage",
		);
		expect(vectorOf(database, "tenant-a-p1")).toBe("");
	});

	it("an unconfirmed passage is kept in the index under a withdrawn kind, and returns to the search kind when confirmed again", async () => {
		const database = createDatabase();
		seedTenant(database, "tenant-a", "active", 1);
		const index = new InMemoryEvidenceVectorIndex();
		await drainAll(database, index);

		database
			.prepare(
				"UPDATE consultations SET status = 'registered', confirmed_at = NULL, confirmed_by_user_id = NULL WHERE id = 'tenant-a-consultation'",
			)
			.run();
		await drainAll(database, index);
		expect(index.records.has("tenant-a-p1")).toBe(true);
		expect(index.records.get("tenant-a-p1")?.metadata.kind).toBe(
			"consultationPassageWithdrawn",
		);
		expect(index.records.get("tenant-a-p1")?.values).toEqual([1, 0]);

		database
			.prepare(
				"UPDATE consultations SET status = 'confirmed', confirmed_at = '2026-01-02', confirmed_by_user_id = 'tenant-a-user' WHERE id = 'tenant-a-consultation'",
			)
			.run();
		await drainAll(database, index);
		expect(index.records.get("tenant-a-p1")?.metadata.kind).toBe(
			"consultationPassage",
		);
		expect(index.records.get("tenant-a-p1")?.values).toEqual([1, 0]);
	});

	it("the purge removes a company in several runs with a cap per run, removes the company row last, and leaves the other company intact", async () => {
		const database = createDatabase();
		seedTenant(database, "tenant-a", "ended", 25);
		seedTenant(database, "tenant-b", "active", 5);
		const index = new InMemoryEvidenceVectorIndex();
		await drainAll(database, index);

		const purge = () =>
			TenantDataPurge({
				tenantData: new D1TenantDataRepository(
					createNodeSqliteDatabase(database),
				),
				objects: { delete: async () => {} },
				clock: new FixedClock(NOW_ISO),
				evidenceVectors: index,
				maxStatementsPerRun: 4,
				rowsPerStatement: 10,
			});

		const runs: number[] = [];
		for (let run = 0; run < 500; run++) {
			await purge();
			runs.push(1);
			const left = (
				database
					.prepare(
						"SELECT count(*) AS count FROM tenants WHERE id = 'tenant-a'",
					)
					.get() as { count: number }
			).count;
			if (left === 0) break;
		}
		expect(runs.length).toBeGreaterThan(1);
		expect(
			(
				database
					.prepare(
						"SELECT count(*) AS count FROM tenants WHERE id = 'tenant-a'",
					)
					.get() as { count: number }
			).count,
		).toBe(0);

		const rowsA = (
			database
				.prepare(
					"SELECT count(*) AS count FROM consultation_passages WHERE consultation_id LIKE 'tenant-a%'",
				)
				.get() as { count: number }
		).count;
		expect(rowsA).toBe(0);
		expect(
			[...index.records.values()].some((r) => r.namespace === "tenant-a"),
		).toBe(false);
		expect(
			(
				database
					.prepare(
						"SELECT count(*) AS count FROM consultation_passages WHERE consultation_id = 'tenant-b-consultation'",
					)
					.get() as { count: number }
			).count,
		).toBe(5);
		expect(
			[...index.records.values()].filter((r) => r.namespace === "tenant-b")
				.length,
		).toBe(5);
	});

	it("a question still finds its passages after the index holds their values, with the index similarity and no D1 vector", async () => {
		const database = createDatabase();
		seedTenant(database, "tenant-a", "active", 3);
		database
			.prepare(
				"UPDATE consultation_passage_embeddings SET vector_json = '[0,1]' WHERE passage_id = 'tenant-a-p2'",
			)
			.run();
		const index = new InMemoryEvidenceVectorIndex();
		await drainAll(database, index);

		const caller: QuestionCaller = {
			tenantId: "tenant-a",
			userId: "tenant-a-user",
			askScope: { kind: "all" },
			canViewScreenCaptures: false,
			organizations: [],
		};
		const found = await new D1EvidenceCandidateSearch(
			createNodeSqliteDatabase(database),
			index,
		).searchCandidates("tenant-a", caller, [1, 0]);

		const similarityOf = (passageId: string) =>
			found.find((candidate) => candidate.passageId === passageId)?.similarity;
		expect(found.map((candidate) => candidate.passageId).sort()).toEqual([
			"tenant-a-p1",
			"tenant-a-p2",
			"tenant-a-p3",
		]);
		expect(similarityOf("tenant-a-p1")).toBe(1);
		expect(similarityOf("tenant-a-p2")).toBe(0);
		expect(similarityOf("tenant-a-p3")).toBe(1);
		expect(found.every((candidate) => candidate.vector === undefined)).toBe(
			true,
		);
	});
});

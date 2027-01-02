import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { InMemoryEvidenceVectorIndex } from "../../vectorize/InMemoryEvidenceVectorIndex";
import { D1EvidenceVectorSync } from "./D1EvidenceVectorSync";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

const migrationsDirectory = fileURLToPath(
	new URL("../../../../migrations", import.meta.url),
);
const EVIDENCE_VECTOR_MIGRATION = "0021_evidence_vector_sync.sql";

const migrationNames = () =>
	readdirSync(migrationsDirectory)
		.filter((name) => name.endsWith(".sql"))
		.sort();

function applyMigrations(database: DatabaseSync, names: string[]) {
	for (const name of names)
		database.exec(readFileSync(join(migrationsDirectory, name), "utf8"));
}

// Opens a database with every migration that precedes the evidence vector sync migration.
function openDatabaseBeforeVectorSync(): DatabaseSync {
	const database = new DatabaseSync(":memory:");
	database.exec("PRAGMA foreign_keys = ON");
	applyMigrations(
		database,
		migrationNames().filter((name) => name < EVIDENCE_VECTOR_MIGRATION),
	);
	return database;
}

function applyVectorSyncMigrationAndLater(database: DatabaseSync) {
	applyMigrations(
		database,
		migrationNames().filter((name) => name >= EVIDENCE_VECTOR_MIGRATION),
	);
}

// Two tenants, one consultation and one reference document each, with embeddings for
// some passages only. Eligible for search: p-confirmed-1, p-confirmed-2, p-other-1,
// r-valid-1, r-shared-1, r-other-1. Not eligible: p-draft-1 (not confirmed),
// p-no-embedding (no embedding), r-valid-2 (no embedding).
const seedSql = `
	INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2020-01-01'), ('other', 'Other', 'other', '2020-01-01');
	INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES
		('sales', 'tenant', 'Sales', NULL), ('sales-child', 'tenant', 'Sales child', 'sales'), ('other-sales', 'other', 'Other sales', NULL);
	INSERT INTO users (id, tenant_id, name, email, organization_id, created_at, experience_start_year) VALUES
		('seller', 'tenant', 'Seller', 'seller@example.test', 'sales', '2020-01-01', 2021),
		('reviewer', 'tenant', 'Accountant', 'accountant@example.test', 'sales', '2020-01-01', NULL),
		('outsider', 'other', 'Other seller', 'other@example.test', 'other-sales', '2020-01-01', 1990);
	INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id) VALUES
		('c-confirmed', 'tenant', 'sales', 'seller', 'Time tracking sale', '2026-01-01T00:30:00+09:00', 'confirmed', 'seller', '2025-12-01', '2030-01-01', '2026-01-02', 'reviewer'),
		('c-draft', 'tenant', 'sales', 'seller', 'Draft sale', '2026-01-01T00:00:00Z', 'awaitingReview', 'seller', '2026-01-01', '2030-01-01', NULL, NULL),
		('c-other', 'other', 'other-sales', 'outsider', 'Other sale', '2026-01-01T00:00:00Z', 'confirmed', 'outsider', '2026-01-01', '2030-01-01', '2026-01-02', 'outsider');
	INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES
		('rec-confirmed', 'c-confirmed', 'upload', 'recording', '2026-01-01', '2026-01-01'),
		('rec-draft', 'c-draft', 'upload', 'recording', '2026-01-01', '2026-01-01'),
		('rec-other', 'c-other', 'upload', 'recording', '2026-01-01', '2026-01-01');
	INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id) VALUES
		('p-confirmed-1', 'c-confirmed', 'rec-confirmed', 1, 0, 1000, 'Expense process', 'Expense process', 'staff', 'seller'),
		('p-confirmed-2', 'c-confirmed', 'rec-confirmed', 2, 1000, 2000, 'Payroll process', 'Payroll process', NULL, NULL),
		('p-no-embedding', 'c-confirmed', 'rec-confirmed', 3, 2000, 3000, 'Invoice process', 'Invoice process', NULL, NULL),
		('p-draft-1', 'c-draft', 'rec-draft', 1, 0, 1000, 'Draft text', 'Draft text', NULL, NULL),
		('p-other-1', 'c-other', 'rec-other', 1, 0, 1000, 'Other process', 'Other process', NULL, NULL);
	INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES
		('p-confirmed-1', 'c-confirmed', 'model', '[1,0]'),
		('p-confirmed-2', 'c-confirmed', 'model', '[0.5,0.5]'),
		('p-draft-1', 'c-draft', 'model', '[1,0]'),
		('p-other-1', 'c-other', 'model', '[1,0]');
	INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, shared_to_child_organizations, status, content_type, created_by_user_id, created_at, updated_at, url) VALUES
		('d-valid', 'tenant', 'sales', 'Expense procedure', 'procedure', 0, 'valid', 'text/plain', 'seller', '2026-01-01', '2026-01-01', NULL),
		('d-shared', 'tenant', 'sales', 'Shared guide', 'guide', 1, 'valid', 'text/plain', 'seller', '2026-01-01', '2026-01-01', NULL),
		('d-other', 'other', 'other-sales', 'Other procedure', 'procedure', 0, 'valid', 'text/plain', 'outsider', '2026-01-01', '2026-01-01', NULL);
	INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES
		('r-valid-1', 'd-valid', 1, 'Submit an expense claim'),
		('r-valid-2', 'd-valid', 2, 'Without an embedding'),
		('r-shared-1', 'd-shared', 1, 'Shared guide text'),
		('r-other-1', 'd-other', 1, 'Other claim');
	INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES
		('r-valid-1', 'model', '[1,0]'), ('r-shared-1', 'model', '[1,0]'), ('r-other-1', 'model', '[1,0]');
`;

type EmbeddedRow = {
	id: string;
	namespace: string;
	kind: "consultationPassage" | "referenceDocumentPassage";
	eligible: number;
	organization_id: string;
	assignee_user_id: string | null;
	shared: number | null;
};

const embeddedRowsSql = `
	SELECT p.id AS id, c.tenant_id AS namespace, 'consultationPassage' AS kind,
		(c.status = 'confirmed') AS eligible,
		c.organization_id AS organization_id, c.assignee_user_id AS assignee_user_id, NULL AS shared
	FROM consultation_passage_embeddings e
	JOIN consultation_passages p ON p.id = e.passage_id
	JOIN consultations c ON c.id = p.consultation_id
	WHERE c.purged_at IS NULL
	UNION ALL
	SELECT p.id, d.tenant_id, 'referenceDocumentPassage',
		(d.status = 'valid'), d.organization_id, NULL, d.shared_to_child_organizations
	FROM reference_document_passage_embeddings e
	JOIN reference_document_passages p ON p.id = e.passage_id
	JOIN reference_documents d ON d.id = p.reference_document_id`;

function expectedRecordsOf(
	database: DatabaseSync,
	index: InMemoryEvidenceVectorIndex,
	stored: Map<string, string>,
) {
	const rows = database.prepare(embeddedRowsSql).all() as EmbeddedRow[];
	return new Map(
		rows.map((row) => {
			const withdrawn = row.eligible === 1 ? "" : "Withdrawn";
			return [
				row.id,
				{
					id: row.id,
					namespace: row.namespace,
					values:
						(stored.get(row.id) ?? "") !== ""
							? (JSON.parse(stored.get(row.id) as string) as number[])
							: (index.records.get(row.id)?.values ?? []),
					metadata:
						row.kind === "consultationPassage"
							? {
									kind: `${row.kind}${withdrawn}`,
									organizationId: row.organization_id,
									assigneeUserId: row.assignee_user_id ?? "",
								}
							: {
									kind: `${row.kind}${withdrawn}`,
									organizationId: row.organization_id,
									sharedToChildOrganizations: row.shared === 1,
								},
				},
			];
		}),
	);
}

function storedVectorsOf(database: DatabaseSync): Map<string, string> {
	return new Map(
		(
			database
				.prepare(
					"SELECT passage_id, vector_json FROM consultation_passage_embeddings UNION ALL SELECT passage_id, vector_json FROM reference_document_passage_embeddings",
				)
				.all() as { passage_id: string; vector_json: string }[]
		).map((row) => [row.passage_id, row.vector_json]),
	);
}

function expectIndexMatchesD1(
	database: DatabaseSync,
	index: InMemoryEvidenceVectorIndex,
) {
	const expected = expectedRecordsOf(
		database,
		index,
		storedVectorsOf(database),
	);
	expect([...index.records.keys()].sort()).toEqual([...expected.keys()].sort());
	for (const [id, record] of expected)
		expect(index.records.get(id)).toEqual(record);
}

// A database seeded before the sync migration, then migrated, then backfilled and drained.
async function baseline() {
	const database = openDatabaseBeforeVectorSync();
	database.exec(seedSql);
	applyVectorSyncMigrationAndLater(database);
	const index = new InMemoryEvidenceVectorIndex();
	const sync = new D1EvidenceVectorSync(
		createNodeSqliteDatabase(database),
		index,
	);
	for (let round = 0; round < 50; round++) {
		const page = await sync.backfillPage(2);
		if (page.done) break;
	}
	await sync.runUntilCaughtUp(50);
	expectIndexMatchesD1(database, index);
	return { database, index, sync };
}

describe("D1EvidenceVectorSync backfill", () => {
	it("imports the vectors stored before the migration and indexes only the eligible ones", async () => {
		const { database, index } = await baseline();
		try {
			expect(index.records.size).toBe(7);
			expect(index.records.get("p-other-1")?.namespace).toBe("other");
			expect(index.records.get("p-confirmed-1")?.namespace).toBe("tenant");
			expect(index.records.get("p-draft-1")?.metadata.kind).toBe(
				"consultationPassageWithdrawn",
			);
			expect(index.records.has("p-no-embedding")).toBe(false);
			expect(index.records.has("r-valid-2")).toBe(false);
		} finally {
			database.close();
		}
	});

	it("pages the backfill, never enqueuing more than the page size, until it reports done", async () => {
		const database = openDatabaseBeforeVectorSync();
		database.exec(seedSql);
		applyVectorSyncMigrationAndLater(database);
		const index = new InMemoryEvidenceVectorIndex();
		try {
			const sync = new D1EvidenceVectorSync(
				createNodeSqliteDatabase(database),
				index,
			);
			let enqueued = 0;
			let done = false;
			for (let round = 0; round < 20 && !done; round++) {
				const page = await sync.backfillPage(2);
				expect(page.enqueued).toBeLessThanOrEqual(2);
				enqueued += page.enqueued;
				done = page.done;
			}
			expect(done).toBe(true);
			// Seven embedding rows exist; the eligible subset is six.
			expect(enqueued).toBeGreaterThanOrEqual(6);
			expect(enqueued).toBeLessThanOrEqual(7);
			await sync.runUntilCaughtUp(50);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("reports what runUntilCaughtUp enqueued and drained", async () => {
		const database = openDatabaseBeforeVectorSync();
		database.exec(seedSql);
		applyVectorSyncMigrationAndLater(database);
		const index = new InMemoryEvidenceVectorIndex();
		try {
			const result = await new D1EvidenceVectorSync(
				createNodeSqliteDatabase(database),
				index,
			).runUntilCaughtUp(50);
			expect(result.enqueued).toBeGreaterThan(0);
			expect(result.drained).toBeGreaterThan(0);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});
});

describe("D1EvidenceVectorSync drain", () => {
	it("keeps a failed write pending so that a later drain applies it", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE consultations SET status = 'confirmed', confirmed_at = '2026-01-03', confirmed_by_user_id = 'reviewer' WHERE id = 'c-draft'",
			);
			index.failNextMutations = 1;
			const failed = await sync.drain(100);
			expect(failed.failed).toBeGreaterThan(0);
			expect(index.records.get("p-draft-1")?.metadata.kind).toBe(
				"consultationPassageWithdrawn",
			);
			const retried = await sync.runUntilCaughtUp(10);
			expect(retried.drained).toBeGreaterThan(0);
			expect(index.records.get("p-draft-1")?.metadata.kind).toBe(
				"consultationPassage",
			);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("applies at most the limit it is given in one drain", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE consultations SET status = 'confirmed', confirmed_at = '2026-01-03', confirmed_by_user_id = 'reviewer' WHERE id = 'c-draft'",
			);
			database.exec(
				"UPDATE consultations SET status = 'awaitingReview', confirmed_at = NULL, confirmed_by_user_id = NULL WHERE id = 'c-confirmed'",
			);
			const limited = await sync.drain(1);
			expect(limited.drained).toBeLessThanOrEqual(1);
			await sync.runUntilCaughtUp(10);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});
});

describe("D1EvidenceVectorSync keeps the index in agreement with D1 after writes", () => {
	it("indexes an embedding row inserted after the backfill", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(`
				INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id)
				VALUES ('p-late', 'c-confirmed', 'rec-confirmed', 4, 3000, 4000, 'Late text', 'Late text', NULL, NULL);
				INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES ('p-late', 'c-confirmed', 'model', '[0.2,0.8]');
			`);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("p-late")?.values).toEqual([0.2, 0.8]);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("replaces the indexed values when a consultation embedding vector is updated", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE consultation_passage_embeddings SET vector_json = '[0,1]' WHERE passage_id = 'p-confirmed-1'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("p-confirmed-1")?.values).toEqual([0, 1]);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("replaces the indexed values when a reference document embedding vector is updated", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE reference_document_passage_embeddings SET vector_json = '[0,1]' WHERE passage_id = 'r-valid-1'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("r-valid-1")?.values).toEqual([0, 1]);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("adds a consultation's passages when it is confirmed", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE consultations SET status = 'confirmed', confirmed_at = '2026-01-03', confirmed_by_user_id = 'reviewer' WHERE id = 'c-draft'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("p-draft-1")).toEqual(
				expect.objectContaining({
					namespace: "tenant",
					metadata: {
						kind: "consultationPassage",
						organizationId: "sales",
						assigneeUserId: "seller",
					},
				}),
			);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("removes a consultation's passages when it is un-confirmed", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE consultations SET status = 'awaitingReview', confirmed_at = NULL, confirmed_by_user_id = NULL WHERE id = 'c-confirmed'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("p-confirmed-1")?.metadata.kind).toBe(
				"consultationPassageWithdrawn",
			);
			expect(index.records.get("p-confirmed-2")?.metadata.kind).toBe(
				"consultationPassageWithdrawn",
			);
			expect(index.records.get("p-other-1")?.metadata.kind).toBe(
				"consultationPassage",
			);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("removes a consultation's passages when it is purged, after its embeddings and passages are deleted", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(`
				UPDATE consultations SET purged_at = '2026-06-01T00:00:00Z' WHERE id = 'c-confirmed';
				DELETE FROM consultation_passage_embeddings WHERE consultation_id = 'c-confirmed';
				DELETE FROM consultation_passages WHERE consultation_id = 'c-confirmed';
			`);
			await sync.runUntilCaughtUp(10);
			expect(index.records.has("p-confirmed-1")).toBe(false);
			expect(index.records.has("p-confirmed-2")).toBe(false);
			expect(index.records.has("p-other-1")).toBe(true);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("removes a consultation's passages when only its embeddings and passages are deleted", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(`
				DELETE FROM consultation_passage_embeddings WHERE consultation_id = 'c-confirmed';
				DELETE FROM consultation_passages WHERE consultation_id = 'c-confirmed';
			`);
			await sync.runUntilCaughtUp(10);
			expect(index.records.has("p-confirmed-1")).toBe(false);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("updates the indexed assignee when a consultation's assignee changes", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE consultations SET assignee_user_id = 'reviewer' WHERE id = 'c-confirmed'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("p-confirmed-1")?.metadata).toEqual({
				kind: "consultationPassage",
				organizationId: "sales",
				assigneeUserId: "reviewer",
			});
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("updates the indexed organization when a consultation's organization changes", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE consultations SET organization_id = 'sales-child' WHERE id = 'c-confirmed'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("p-confirmed-2")?.metadata).toEqual({
				kind: "consultationPassage",
				organizationId: "sales-child",
				assigneeUserId: "seller",
			});
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("removes a reference document's passages when the document is deleted with its embeddings and passages", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(`
				DELETE FROM reference_document_passage_embeddings WHERE passage_id IN (SELECT id FROM reference_document_passages WHERE reference_document_id = 'd-shared');
				DELETE FROM reference_document_passages WHERE reference_document_id = 'd-shared';
				DELETE FROM reference_documents WHERE id = 'd-shared';
			`);
			await sync.runUntilCaughtUp(10);
			expect(index.records.has("r-shared-1")).toBe(false);
			expect(index.records.has("r-valid-1")).toBe(true);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("removes a reference document's passages while it is not valid and restores them when it is valid again", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE reference_documents SET status = 'pendingUpdate' WHERE id = 'd-valid'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("r-valid-1")?.metadata.kind).toBe(
				"referenceDocumentPassageWithdrawn",
			);
			expectIndexMatchesD1(database, index);
			database.exec(
				"UPDATE reference_documents SET status = 'valid' WHERE id = 'd-valid'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("r-valid-1")?.metadata.kind).toBe(
				"referenceDocumentPassage",
			);
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("updates the indexed organization when a reference document's organization changes", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(
				"UPDATE reference_documents SET organization_id = 'sales-child' WHERE id = 'd-valid'",
			);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("r-valid-1")?.metadata).toEqual({
				kind: "referenceDocumentPassage",
				organizationId: "sales-child",
				sharedToChildOrganizations: false,
			});
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("updates the indexed shared flag when a reference document's sharing changes", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(`
				UPDATE reference_documents SET shared_to_child_organizations = 1 WHERE id = 'd-valid';
				UPDATE reference_documents SET shared_to_child_organizations = 0 WHERE id = 'd-shared';
			`);
			await sync.runUntilCaughtUp(10);
			expect(index.records.get("r-valid-1")?.metadata).toEqual({
				kind: "referenceDocumentPassage",
				organizationId: "sales",
				sharedToChildOrganizations: true,
			});
			expect(index.records.get("r-shared-1")?.metadata).toEqual({
				kind: "referenceDocumentPassage",
				organizationId: "sales",
				sharedToChildOrganizations: false,
			});
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});

	it("removes one tenant's vectors when its data is purged, deleting embedding rows before their parents, and keeps the other tenant's", async () => {
		const { database, index, sync } = await baseline();
		try {
			database.exec(`
				DELETE FROM reference_document_passage_embeddings WHERE passage_id IN (
					SELECT p.id FROM reference_document_passages p JOIN reference_documents d ON d.id = p.reference_document_id WHERE d.tenant_id = 'tenant');
				DELETE FROM reference_document_passages WHERE reference_document_id IN (SELECT id FROM reference_documents WHERE tenant_id = 'tenant');
				DELETE FROM reference_documents WHERE tenant_id = 'tenant';
				DELETE FROM consultation_passage_embeddings WHERE consultation_id IN (SELECT id FROM consultations WHERE tenant_id = 'tenant');
				DELETE FROM consultation_passages WHERE consultation_id IN (SELECT id FROM consultations WHERE tenant_id = 'tenant');
				DELETE FROM consultation_recordings WHERE consultation_id IN (SELECT id FROM consultations WHERE tenant_id = 'tenant');
				DELETE FROM consultations WHERE tenant_id = 'tenant';
			`);
			await sync.runUntilCaughtUp(10);
			expect(
				[...index.records.values()].filter(
					(record) => record.namespace === "tenant",
				),
			).toEqual([]);
			expect(index.records.get("p-other-1")?.namespace).toBe("other");
			expect(index.records.get("r-other-1")?.namespace).toBe("other");
			expectIndexMatchesD1(database, index);
		} finally {
			database.close();
		}
	});
});

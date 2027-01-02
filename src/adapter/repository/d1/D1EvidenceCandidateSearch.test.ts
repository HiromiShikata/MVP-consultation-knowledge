import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	canViewConsultation,
	canViewReferenceDocument,
	type OrganizationViewScope,
} from "../../../domain/consultation/consultationVisibility";
import type { Organization } from "../../../domain/entity/Organization";
import type {
	EvidenceCandidate,
	QuestionCaller,
} from "../../../domain/usecase/questionPorts";
import type {
	EvidenceVectorIndex,
	EvidenceVectorRecord,
} from "../../../domain/usecase/evidenceVectorIndex";
import { InMemoryEvidenceVectorIndex } from "../../vectorize/InMemoryEvidenceVectorIndex";
import { D1EvidenceCandidateSearch } from "./D1EvidenceCandidateSearch";
import { D1QuestionRepository } from "./D1QuestionRepository";
import type { D1RepositoryStatement } from "./D1RepositoryDatabase";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

const migrationsDirectory = fileURLToPath(
	new URL("../../../../migrations", import.meta.url),
);

function openDatabase(): DatabaseSync {
	const database = new DatabaseSync(":memory:");
	database.exec("PRAGMA foreign_keys = ON");
	for (const name of readdirSync(migrationsDirectory)
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(readFileSync(join(migrationsDirectory, name), "utf8"));
	database.exec(seedSql);
	return database;
}

// Eligible for search: p-confirmed-1, p-confirmed-2, p-mine-1, p-other-1, r-valid-1, r-shared-1, r-other-1.
// Not eligible: p-draft-1 (not confirmed), p-no-embedding, r-valid-2 (no embedding).
const seedSql = `
	INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2020-01-01'), ('other', 'Other', 'other', '2020-01-01');
	INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES
		('sales', 'tenant', 'Sales', NULL), ('sales-child', 'tenant', 'Sales child', 'sales'), ('other-sales', 'other', 'Other sales', NULL);
	INSERT INTO users (id, tenant_id, name, email, organization_id, created_at, experience_start_year) VALUES
		('seller', 'tenant', 'Seller', 'seller@example.test', 'sales', '2020-01-01', 2021),
		('reviewer', 'tenant', 'Accountant', 'accountant@example.test', 'sales-child', '2020-01-01', NULL),
		('outsider', 'other', 'Other seller', 'other@example.test', 'other-sales', '2020-01-01', 1990);
	INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id) VALUES
		('c-confirmed', 'tenant', 'sales', 'seller', 'Time tracking sale', '2026-01-01T00:30:00+09:00', 'confirmed', 'seller', '2025-12-01', '2030-01-01', '2026-01-02', 'reviewer'),
		('c-draft', 'tenant', 'sales', 'seller', 'Draft sale', '2026-01-01T00:00:00Z', 'awaitingReview', 'seller', '2026-01-01', '2030-01-01', NULL, NULL),
		('c-mine', 'tenant', 'sales-child', 'reviewer', 'Reviewer sale', '2026-01-01T00:00:00Z', 'confirmed', 'reviewer', '2026-01-01', '2030-01-01', '2026-01-02', 'reviewer'),
		('c-other', 'other', 'other-sales', 'outsider', 'Other sale', '2026-01-01T00:00:00Z', 'confirmed', 'outsider', '2026-01-01', '2030-01-01', '2026-01-02', 'outsider');
	INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES
		('rec-confirmed', 'c-confirmed', 'upload', 'recording', '2026-01-01', '2026-01-01'),
		('rec-draft', 'c-draft', 'upload', 'recording', '2026-01-01', '2026-01-01'),
		('rec-mine', 'c-mine', 'upload', 'recording', '2026-01-01', '2026-01-01'),
		('rec-other', 'c-other', 'upload', 'recording', '2026-01-01', '2026-01-01');
	INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id) VALUES
		('p-confirmed-1', 'c-confirmed', 'rec-confirmed', 1, 0, 1000, 'Expense process', 'Expense process', 'staff', 'seller'),
		('p-confirmed-2', 'c-confirmed', 'rec-confirmed', 2, 1000, 2000, 'Payroll process', 'Payroll process', NULL, NULL),
		('p-no-embedding', 'c-confirmed', 'rec-confirmed', 3, 2000, 3000, 'Invoice process', 'Invoice process', NULL, NULL),
		('p-draft-1', 'c-draft', 'rec-draft', 1, 0, 1000, 'Draft text', 'Draft text', NULL, NULL),
		('p-mine-1', 'c-mine', 'rec-mine', 1, 0, 1000, 'Reviewer text', 'Reviewer text', 'staff', 'reviewer'),
		('p-other-1', 'c-other', 'rec-other', 1, 0, 1000, 'Other process', 'Other process', NULL, NULL);
	INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES
		('p-confirmed-1', 'c-confirmed', 'model', '[1,0]'),
		('p-confirmed-2', 'c-confirmed', 'model', '[0.5,0.5]'),
		('p-draft-1', 'c-draft', 'model', '[1,0]'),
		('p-mine-1', 'c-mine', 'model', '[0,1]'),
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

const organizations: Organization[] = [
	{ id: "sales", tenantId: "tenant", name: "Sales", parentId: null },
	{
		id: "sales-child",
		tenantId: "tenant",
		name: "Sales child",
		parentId: "sales",
	},
];

const scopeOf = (...organizationIds: string[]): OrganizationViewScope => ({
	kind: "organizations",
	organizationIds,
});

const callerWith = (
	overrides: Partial<QuestionCaller> = {},
): QuestionCaller => ({
	tenantId: "tenant",
	userId: "reviewer",
	askScope: { kind: "all" },
	canViewScreenCaptures: false,
	organizations,
	...overrides,
});

// The index content D1 implies, derived with plain SQL (not through any sync code).
type EligibleRow = {
	id: string;
	namespace: string;
	vector_json: string;
	kind: "consultationPassage" | "referenceDocumentPassage";
	organization_id: string;
	assignee_user_id: string | null;
	shared: number | null;
};
const eligibleRowsSql = `
	SELECT p.id AS id, c.tenant_id AS namespace, e.vector_json AS vector_json, 'consultationPassage' AS kind,
		c.organization_id AS organization_id, c.assignee_user_id AS assignee_user_id, NULL AS shared
	FROM consultation_passage_embeddings e
	JOIN consultation_passages p ON p.id = e.passage_id
	JOIN consultations c ON c.id = p.consultation_id
	WHERE c.status = 'confirmed' AND c.purged_at IS NULL
	UNION ALL
	SELECT p.id, d.tenant_id, e.vector_json, 'referenceDocumentPassage', d.organization_id, NULL, d.shared_to_child_organizations
	FROM reference_document_passage_embeddings e
	JOIN reference_document_passages p ON p.id = e.passage_id
	JOIN reference_documents d ON d.id = p.reference_document_id
	WHERE d.status = 'valid'`;

function recordsFromD1(database: DatabaseSync): EvidenceVectorRecord[] {
	return (database.prepare(eligibleRowsSql).all() as EligibleRow[]).map(
		(row) => ({
			id: row.id,
			namespace: row.namespace,
			values: JSON.parse(row.vector_json) as number[],
			metadata:
				row.kind === "consultationPassage"
					? {
							kind: row.kind,
							organizationId: row.organization_id,
							assigneeUserId: row.assignee_user_id ?? "",
						}
					: {
							kind: row.kind,
							organizationId: row.organization_id,
							sharedToChildOrganizations: row.shared === 1,
						},
		}),
	);
}

async function fullIndex(
	database: DatabaseSync,
	exclude: string[] = [],
): Promise<InMemoryEvidenceVectorIndex> {
	const index = new InMemoryEvidenceVectorIndex();
	await index.upsert(
		recordsFromD1(database).filter((record) => !exclude.includes(record.id)),
	);
	return index;
}

// Counts the rows each SELECT returns from the D1-like database.
function countingDatabase(database: DatabaseSync) {
	const base = createNodeSqliteDatabase(database);
	let rowsRead = 0;
	const counted = (
		statement: D1RepositoryStatement,
	): D1RepositoryStatement => ({
		bind: (...values) => counted(statement.bind(...values)),
		all: async <T = Record<string, unknown>>() => {
			const result = await statement.all<T>();
			rowsRead += result.results.length;
			return result;
		},
		first: async <T = Record<string, unknown>>() => {
			const row = await statement.first<T>();
			if (row) rowsRead += 1;
			return row;
		},
		run: () => statement.run(),
	});
	return {
		database: {
			prepare: (query: string) => counted(base.prepare(query)),
			batch: base.batch,
		},
		rowsRead: () => rowsRead,
	};
}

// Records the ids each index query returns, so that D1 reads can be compared with them.
function recordingIndex(index: InMemoryEvidenceVectorIndex) {
	const returned = new Set<string>();
	const wrapped: EvidenceVectorIndex = {
		upsert: (records) => index.upsert(records),
		deleteByIds: (namespace, ids) => index.deleteByIds(namespace, ids),
		query: async (input) => {
			const matches = await index.query(input);
			for (const match of matches) returned.add(match.id);
			return matches;
		},
	};
	return { index: wrapped, returned };
}

const idsOf = (candidates: EvidenceCandidate[]) =>
	candidates.map((candidate) => candidate.passageId).sort();

describe("D1EvidenceCandidateSearch without an index", () => {
	it("returns exactly what the repository's listCandidates returns", async () => {
		const database = openDatabase();
		try {
			const search = new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				undefined,
			);
			expect(
				await search.searchCandidates("tenant", callerWith(), [1, 0]),
			).toEqual(
				await new D1QuestionRepository(
					createNodeSqliteDatabase(database),
				).listCandidates("tenant"),
			);
		} finally {
			database.close();
		}
	});
});

describe("D1EvidenceCandidateSearch with an index", () => {
	it("returns only the candidates the index returns, with the same content the repository gives", async () => {
		const database = openDatabase();
		try {
			const index = await fullIndex(database, ["p-confirmed-2"]);
			const search = new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			);
			const found = await search.searchCandidates(
				"tenant",
				callerWith(),
				[1, 0],
			);
			expect(idsOf(found)).toEqual(
				["p-confirmed-1", "p-mine-1", "r-shared-1", "r-valid-1"].sort(),
			);
			const repository = await new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			).listCandidates("tenant");
			expect(found).toEqual(
				expect.arrayContaining(
					repository
						.filter((candidate) => candidate.passageId === "p-confirmed-1")
						.map((candidate) => expect.objectContaining(candidate)),
				),
			);
		} finally {
			database.close();
		}
	});

	it("drops a candidate whose consultation was un-confirmed after the index was built", async () => {
		const database = openDatabase();
		try {
			const index = await fullIndex(database);
			database.exec(
				"UPDATE consultations SET status = 'awaitingReview', confirmed_at = NULL, confirmed_by_user_id = NULL WHERE id = 'c-confirmed'",
			);
			const found = await new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			).searchCandidates("tenant", callerWith(), [1, 0]);
			expect(idsOf(found)).not.toContain("p-confirmed-1");
			expect(idsOf(found)).not.toContain("p-confirmed-2");
			expect(idsOf(found)).toContain("p-mine-1");
		} finally {
			database.close();
		}
	});

	it("drops a candidate whose consultation was purged after the index was built", async () => {
		const database = openDatabase();
		try {
			const index = await fullIndex(database);
			database.exec(
				"UPDATE consultations SET purged_at = '2026-06-01T00:00:00Z' WHERE id = 'c-mine'",
			);
			const found = await new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			).searchCandidates("tenant", callerWith(), [1, 0]);
			expect(idsOf(found)).not.toContain("p-mine-1");
		} finally {
			database.close();
		}
	});

	it("drops a reference document that is no longer valid after the index was built", async () => {
		const database = openDatabase();
		try {
			const index = await fullIndex(database);
			database.exec(
				"UPDATE reference_documents SET status = 'pendingUpdate' WHERE id = 'd-valid'",
			);
			const found = await new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			).searchCandidates("tenant", callerWith(), [1, 0]);
			expect(idsOf(found)).not.toContain("r-valid-1");
		} finally {
			database.close();
		}
	});

	it("drops an index id that has no row in D1", async () => {
		const database = openDatabase();
		try {
			const index = await fullIndex(database);
			await index.upsert([
				{
					id: "ghost-passage",
					namespace: "tenant",
					values: [1, 0],
					metadata: {
						kind: "consultationPassage",
						organizationId: "sales",
						assigneeUserId: "reviewer",
					},
				},
			]);
			const found = await new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			).searchCandidates("tenant", callerWith(), [1, 0]);
			expect(idsOf(found)).not.toContain("ghost-passage");
		} finally {
			database.close();
		}
	});

	it("never returns a passage stored in another tenant's namespace", async () => {
		const database = openDatabase();
		try {
			const index = await fullIndex(database);
			const found = await new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			).searchCandidates("tenant", callerWith(), [1, 0]);
			expect(idsOf(found)).not.toContain("p-other-1");
			expect(idsOf(found)).not.toContain("r-other-1");
		} finally {
			database.close();
		}
	});

	it("queries the index at most four times, each with a topK of at most 100", async () => {
		const database = openDatabase();
		try {
			const index = await fullIndex(database);
			await new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			).searchCandidates(
				"tenant",
				callerWith({
					askScope: scopeOf("sales-child"),
					documentScope: scopeOf("sales-child"),
				}),
				[1, 0],
			);
			expect(index.queryCount).toBeGreaterThan(0);
			expect(index.queryCount).toBeLessThanOrEqual(4);
			expect(index.maxTopKSeen).toBeLessThanOrEqual(100);
		} finally {
			database.close();
		}
	});

	it("reads from D1 no more rows than the distinct ids the index returned", async () => {
		const database = openDatabase();
		try {
			const base = await fullIndex(database);
			const { index, returned } = recordingIndex(base);
			const counted = countingDatabase(database);
			await new D1EvidenceCandidateSearch(
				counted.database,
				index,
			).searchCandidates("tenant", callerWith(), [1, 0]);
			expect(returned.size).toBeGreaterThan(0);
			expect(counted.rowsRead()).toBeLessThanOrEqual(returned.size);
		} finally {
			database.close();
		}
	});

	it("finds the same visible candidates as a brute force over every D1 row", async () => {
		const database = openDatabase();
		try {
			const caller = callerWith({
				userId: "reviewer",
				askScope: scopeOf("sales-child"),
			});
			const visibleOf = (candidate: EvidenceCandidate) =>
				candidate.kind === "consultationPassage"
					? canViewConsultation(
							{
								assigneeUserId: candidate.assigneeUserId,
								organizationId: candidate.organizationId,
							},
							{ userId: caller.userId },
							caller.askScope,
						)
					: canViewReferenceDocument(
							{
								organizationId: candidate.organizationId,
								sharedToChildOrganizations:
									candidate.sharedToChildOrganizations,
							},
							caller.documentScope ?? caller.askScope,
							caller.organizations,
						);
			const everything = await new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			).listCandidates("tenant");
			const bruteForce = everything.filter(visibleOf);
			const index = await fullIndex(database);
			const searched = await new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			).searchCandidates("tenant", caller, [1, 0]);
			expect(idsOf(searched.filter(visibleOf))).toEqual(idsOf(bruteForce));
			expect(idsOf(bruteForce)).toEqual(["p-mine-1", "r-shared-1"]);
		} finally {
			database.close();
		}
	});
});

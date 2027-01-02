import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	canViewConsultation,
	canViewReferenceDocument,
	type OrganizationViewScope,
} from "../../domain/consultation/consultationVisibility";
import type { Organization } from "../../domain/entity/Organization";
import type {
	EvidenceCandidate,
	QuestionCaller,
} from "../../domain/usecase/questionPorts";
import type { EvidenceVectorRecord } from "../../domain/usecase/evidenceVectorIndex";
import { D1EvidenceCandidateSearch } from "../repository/d1/D1EvidenceCandidateSearch";
import { D1QuestionRepository } from "../repository/d1/D1QuestionRepository";
import type { D1RepositoryStatement } from "../repository/d1/D1RepositoryDatabase";
import { createNodeSqliteDatabase } from "../repository/d1/nodeSqliteDatabase";
import { InMemoryEvidenceVectorIndex } from "./InMemoryEvidenceVectorIndex";

const migrationsDirectory = fileURLToPath(
	new URL("../../../migrations", import.meta.url),
);

const ORGANIZATION_COUNT = 10;
const USER_COUNT = 20;
const LARGE = { consultations: 360, passagesPerConsultation: 600 };
const SMALL = { consultations: 6, passagesPerConsultation: 10 };

function openDatabase(): DatabaseSync {
	const database = new DatabaseSync(":memory:");
	database.exec("PRAGMA foreign_keys = ON");
	for (const name of readdirSync(migrationsDirectory)
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(readFileSync(join(migrationsDirectory, name), "utf8"));
	return database;
}

// Seeds tenant "tenant" with organizations org-0..org-9, users user-0..user-19,
// consultations c-0..c-N (each confirmed, assigned to user-(i % 20), in org-(i % 10)),
// one recording and passagesPerConsultation passages with embeddings per consultation,
// and one valid reference document per organization with one passage.
function seed(
	database: DatabaseSync,
	size: { consultations: number; passagesPerConsultation: number },
) {
	database.exec(
		"INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2020-01-01')",
	);
	const orgInsert = database.prepare(
		"INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES (?, 'tenant', ?, ?)",
	);
	for (let index = 0; index < ORGANIZATION_COUNT; index += 1)
		orgInsert.run(`org-${index}`, `Org ${index}`, index === 0 ? null : "org-0");
	const userInsert = database.prepare(
		"INSERT INTO users (id, tenant_id, name, email, organization_id, created_at, experience_start_year) VALUES (?, 'tenant', ?, ?, ?, '2020-01-01', NULL)",
	);
	for (let index = 0; index < USER_COUNT; index += 1)
		userInsert.run(
			`user-${index}`,
			`User ${index}`,
			`user${index}@example.test`,
			`org-${index % ORGANIZATION_COUNT}`,
		);
	const consultationInsert = database.prepare(
		"INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id) VALUES (?, 'tenant', ?, ?, ?, '2026-01-01T00:00:00Z', 'confirmed', ?, '2026-01-01', '2030-01-01', '2026-01-02', ?)",
	);
	const recordingInsert = database.prepare(
		"INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES (?, ?, 'upload', 'recording', '2026-01-01', '2026-01-01')",
	);
	database.exec("BEGIN");
	const passageRows: string[] = [];
	const embeddingRows: string[] = [];
	for (let c = 0; c < size.consultations; c += 1) {
		const consultationId = `c-${c}`;
		const organizationId = `org-${c % ORGANIZATION_COUNT}`;
		const assignee = `user-${c % USER_COUNT}`;
		consultationInsert.run(
			consultationId,
			organizationId,
			assignee,
			`Consultation ${c}`,
			assignee,
			assignee,
		);
		recordingInsert.run(`rec-${c}`, consultationId);
		for (let p = 0; p < size.passagesPerConsultation; p += 1) {
			const passageId = `p-${c}-${p}`;
			passageRows.push(
				`('${passageId}', '${consultationId}', 'rec-${c}', ${p + 1}, 0, 1000, 'text ${passageId}', 'text ${passageId}', NULL, NULL)`,
			);
			embeddingRows.push(
				`('${passageId}', '${consultationId}', 'model', '${vectorOf(c, p)}')`,
			);
		}
	}
	insertInChunks(
		database,
		"INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id) VALUES ",
		passageRows,
	);
	insertInChunks(
		database,
		"INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES ",
		embeddingRows,
	);
	const documentInsert = database.prepare(
		"INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, shared_to_child_organizations, status, content_type, created_by_user_id, created_at, updated_at, url) VALUES (?, 'tenant', ?, ?, 'procedure', ?, 'valid', 'text/plain', 'user-0', '2026-01-01', '2026-01-01', NULL)",
	);
	const referencePassageInsert = database.prepare(
		"INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES (?, ?, 1, 'reference text')",
	);
	const referenceEmbeddingInsert = database.prepare(
		"INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES (?, 'model', ?)",
	);
	for (let index = 0; index < ORGANIZATION_COUNT; index += 1) {
		documentInsert.run(
			`d-${index}`,
			`org-${index}`,
			`Document ${index}`,
			index % 2,
		);
		referencePassageInsert.run(`r-${index}`, `d-${index}`);
		referenceEmbeddingInsert.run(`r-${index}`, vectorOf(index, 0));
	}
	database.exec("COMMIT");
}

const SEED_ROWS_PER_STATEMENT = 500;

function insertInChunks(
	database: DatabaseSync,
	statementStart: string,
	rows: string[],
): void {
	for (let start = 0; start < rows.length; start += SEED_ROWS_PER_STATEMENT)
		database.exec(
			`${statementStart}${rows.slice(start, start + SEED_ROWS_PER_STATEMENT).join(", ")}`,
		);
}

// Four-dimensional vectors, varied enough that cosine order is not trivial.
function vectorOf(a: number, b: number): string {
	return JSON.stringify([
		Math.cos(a * 0.01 + b * 0.001),
		Math.sin(a * 0.01 + b * 0.001),
		Math.cos(b * 0.02),
		Math.sin(b * 0.02),
	]);
}

type Row = {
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
	return (database.prepare(eligibleRowsSql).all() as Row[]).map((row) => ({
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
	}));
}

const organizations: Organization[] = Array.from(
	{ length: ORGANIZATION_COUNT },
	(_, index) => ({
		id: `org-${index}`,
		tenantId: "tenant",
		name: `Org ${index}`,
		parentId: index === 0 ? null : "org-0",
	}),
);

// user-0 is the caller; askScope covers org-0..org-4.
const caller: QuestionCaller = {
	tenantId: "tenant",
	userId: "user-0",
	askScope: {
		kind: "organizations",
		organizationIds: ["org-0", "org-1", "org-2", "org-3", "org-4"],
	} as OrganizationViewScope,
	canViewScreenCaptures: false,
	organizations,
};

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

describe("evidence vector search at production-like scale", () => {
	it("keeps index queries within topK 100 and at most four queries, and reads no more D1 rows than 400", async () => {
		const database = openDatabase();
		try {
			seed(database, LARGE);
			const index = new InMemoryEvidenceVectorIndex();
			const records = recordsFromD1(database);
			expect(records.length).toBe(
				LARGE.consultations * LARGE.passagesPerConsultation +
					ORGANIZATION_COUNT,
			);
			await index.upsert(records);
			const counted = countingDatabase(database);
			const found = await new D1EvidenceCandidateSearch(
				counted.database,
				index,
			).searchCandidates("tenant", caller, [1, 0, 0, 0]);
			expect(found.length).toBeGreaterThan(0);
			expect(index.queryCount).toBeLessThanOrEqual(4);
			expect(index.maxTopKSeen).toBeLessThanOrEqual(100);
			expect(counted.rowsRead()).toBeLessThanOrEqual(400);
		} finally {
			database.close();
		}
	}, 120_000);

	it("returns the same visible candidates as a brute force over every D1 row on a small seeded database", async () => {
		const database = openDatabase();
		try {
			seed(database, SMALL);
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
			const bruteForce = everything
				.filter(visibleOf)
				.map((c) => c.passageId)
				.sort();
			const index = new InMemoryEvidenceVectorIndex();
			await index.upsert(recordsFromD1(database));
			const searched = await new D1EvidenceCandidateSearch(
				createNodeSqliteDatabase(database),
				index,
			).searchCandidates("tenant", caller, [1, 0, 0, 0]);
			expect(
				searched
					.filter(visibleOf)
					.map((c) => c.passageId)
					.sort(),
			).toEqual(bruteForce);
			expect(bruteForce.length).toBeGreaterThan(0);
		} finally {
			database.close();
		}
	});
});

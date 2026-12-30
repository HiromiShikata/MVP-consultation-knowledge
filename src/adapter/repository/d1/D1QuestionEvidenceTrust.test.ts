import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { D1QuestionRepository } from "./D1QuestionRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

function openDatabase(): DatabaseSync {
	const database = new DatabaseSync(":memory:");
	database.exec("PRAGMA foreign_keys = ON");
	for (const name of [
		"0001_foundation.sql",
		"0002_consultation.sql",
		"0003_permission_keys.sql",
		"0004_user_last_login.sql",
		"0005_evidence_provenance.sql",
		"0006_reference_document_kind.sql",
		"0008_passage_addressee_participant.sql",
	]) {
		database.exec(
			readFileSync(
				fileURLToPath(
					new URL(`../../../../migrations/${name}`, import.meta.url),
				),
				"utf8",
			),
		);
	}
	database.exec(`
		INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2020-01-01'), ('other', 'Other', 'other', '2020-01-01');
		INSERT INTO organizations (id, tenant_id, name) VALUES ('sales', 'tenant', 'Sales'), ('other-sales', 'other', 'Other sales');
		INSERT INTO users (id, tenant_id, name, email, organization_id, created_at, experience_start_year) VALUES
			('seller', 'tenant', 'Seller', 'seller@example.test', 'sales', '2020-01-01', 2021),
			('reviewer', 'tenant', 'Accountant', 'accountant@example.test', 'sales', '2020-01-01', NULL),
			('outsider', 'other', 'Other seller', 'other@example.test', 'other-sales', '2020-01-01', 1990);
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id) VALUES
			('meeting', 'tenant', 'sales', 'seller', 'Time tracking sale', '2026-01-01T00:30:00+09:00', 'confirmed', 'seller', '2025-12-01', '2030-01-01', '2026-01-02', 'reviewer'),
			('foreign-ref', 'tenant', 'sales', 'seller', 'Expense questions', '2026-01-01T00:00:00Z', 'confirmed', 'seller', '2026-01-01', '2030-01-01', '2026-01-02', 'outsider'),
			('other-meeting', 'other', 'other-sales', 'outsider', 'Other sale', '2026-01-01T00:00:00Z', 'confirmed', 'outsider', '2026-01-01', '2030-01-01', '2026-01-02', 'outsider');
		INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES
			('recording', 'meeting', 'upload', 'recording', '2026-01-01', '2026-01-01'),
			('foreign-recording', 'foreign-ref', 'upload', 'recording', '2026-01-01', '2026-01-01'),
			('other-recording', 'other-meeting', 'upload', 'recording', '2026-01-01', '2026-01-01');
		INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id) VALUES
			('statement', 'meeting', 'recording', 1, 0, 1000, 'Expense process', 'Expense process', 'staff', 'seller'),
			('unknown', 'meeting', 'recording', 2, 1000, 2000, 'Payroll process', 'Payroll process', 'staff', 'reviewer'),
			('foreign-speaker', 'foreign-ref', 'foreign-recording', 1, 0, 1000, 'Invoice process', 'Invoice process', 'staff', 'outsider'),
			('other-statement', 'other-meeting', 'other-recording', 1, 0, 1000, 'Other process', 'Other process', 'staff', 'outsider');
		INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES
			('statement', 'meeting', 'model', '[1,0]'), ('unknown', 'meeting', 'model', '[1,0]'),
			('foreign-speaker', 'foreign-ref', 'model', '[1,0]'), ('other-statement', 'other-meeting', 'model', '[1,0]');
		INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, status, content_type, created_by_user_id, created_at, updated_at, url) VALUES
			('document', 'tenant', 'sales', 'Expense procedure', 'procedure', 'valid', 'text/plain', 'seller', '2026-01-01', '2026-01-01', 'https://example.test/expenses'),
			('other-document', 'other', 'other-sales', 'Other procedure', 'procedure', 'valid', 'text/plain', 'outsider', '2026-01-01', '2026-01-01', NULL);
		INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES ('section', 'document', 1, 'Submit an expense claim'), ('other-section', 'other-document', 1, 'Other claim');
		INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES ('section', 'model', '[1,0]'), ('other-section', 'model', '[1,0]');
	`);
	return database;
}

describe("D1QuestionRepository evidence trust sources", () => {
	it("maps speaker experience at the UTC consultation year and independent reviewer", async () => {
		const database = openDatabase();
		try {
			const candidates = await new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			).listCandidates("tenant");
			expect(
				candidates.find((candidate) => candidate.passageId === "statement"),
			).toMatchObject({
				trustSource: {
					kind: "statement",
					experienceYears: 4,
					speakerUserId: "seller",
					confirmedByUserId: "reviewer",
				},
			});
			expect(
				candidates.find((candidate) => candidate.passageId === "unknown"),
			).toMatchObject({
				trustSource: {
					kind: "statement",
					experienceYears: null,
					speakerUserId: "reviewer",
					confirmedByUserId: "reviewer",
				},
			});
		} finally {
			database.close();
		}
	});

	it("does not infer official status from an ordinary procedure or its URL", async () => {
		const database = openDatabase();
		try {
			const candidates = await new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			).listCandidates("tenant");
			expect(
				candidates.find((candidate) => candidate.passageId === "section"),
			).toMatchObject({
				trustSource: {
					kind: "document",
					isOfficial: null,
					isCurrentVersion: null,
				},
			});
		} finally {
			database.close();
		}
	});

	it("never exposes other tenants' candidates or trusts foreign user references", async () => {
		const database = openDatabase();
		try {
			const candidates = await new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			).listCandidates("tenant");
			expect(candidates.map((candidate) => candidate.passageId)).not.toContain(
				"other-statement",
			);
			expect(candidates.map((candidate) => candidate.passageId)).not.toContain(
				"other-section",
			);
			expect(
				candidates.find(
					(candidate) => candidate.passageId === "foreign-speaker",
				),
			).toMatchObject({
				trustSource: {
					kind: "statement",
					experienceYears: null,
					speakerUserId: null,
					confirmedByUserId: null,
				},
			});
		} finally {
			database.close();
		}
	});
});

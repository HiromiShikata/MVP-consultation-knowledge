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
		INSERT INTO organizations (id, tenant_id, name) VALUES ('sales', 'tenant', 'Sales'), ('accounting', 'tenant', 'Accounting'), ('other-sales', 'other', 'Other sales');
		INSERT INTO users (id, tenant_id, name, email, organization_id, created_at, position, experience_start_year) VALUES
			('seller', 'tenant', 'Seller', 'seller@example.test', 'sales', '2020-01-01', 'Representative', 2021),
			('accountant', 'tenant', 'Accountant', 'accountant@example.test', 'accounting', '2020-01-01', NULL, NULL),
			('outsider', 'other', 'Other seller', 'other@example.test', 'other-sales', '2020-01-01', 'Director', 1990);
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id) VALUES
			('meeting', 'tenant', 'sales', 'seller', 'Time tracking sale', '2026-01-01T10:00:00Z', 'confirmed', 'seller', '2026-01-01', '2030-01-01', '2026-01-02T10:00:00Z', 'accountant'),
			('foreign-ref', 'tenant', 'sales', 'seller', 'Expense questions', '2026-01-03T10:00:00Z', 'confirmed', 'seller', '2026-01-01', '2030-01-01', '2026-01-04T10:00:00Z', 'outsider');
		INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES
			('recording', 'meeting', 'upload', 'recording', '2026-01-01', '2026-01-01'),
			('foreign-recording', 'foreign-ref', 'upload', 'recording', '2026-01-01', '2026-01-01');
		INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id, addressee_user_id) VALUES
			('statement', 'meeting', 'recording', 1, 0, 1000, 'Customer name is private', '■■■■ is private', 'staff', 'seller', 'accountant'),
			('missing', 'meeting', 'recording', 2, 1000, 2000, 'Expense process', 'Expense process', 'staff', 'accountant', NULL),
			('foreign', 'foreign-ref', 'foreign-recording', 1, 0, 1000, 'Invoice process', 'Invoice process', 'staff', 'outsider', 'outsider');
		INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, status, content_type, created_by_user_id, created_at, updated_at, version, issuing_department, last_updated_at, url) VALUES
			('document', 'tenant', 'accounting', 'Expense policy', 'procedure', 'valid', 'text/plain', 'seller', '2026-01-01', '2026-01-01', '2', 'Accounting', '2026-02-01', 'https://example.test/expenses'),
			('missing-document', 'tenant', 'accounting', 'Invoice procedure', 'procedure', 'valid', 'text/plain', 'seller', '2026-01-01', '2026-01-01', NULL, NULL, NULL, NULL),
			('other-document', 'other', 'other-sales', 'Other procedure', 'procedure', 'valid', 'text/plain', 'outsider', '2026-01-01', '2026-01-01', '1', 'Other sales', '2026-01-01', NULL);
		INSERT INTO reference_document_passages (id, reference_document_id, sequence, text, heading) VALUES
			('section', 'document', 1, 'Submit an expense claim', 'Reimbursement'),
			('missing-section', 'missing-document', 1, 'Process the invoice', NULL),
			('other-section', 'other-document', 1, 'Other procedure', 'Other heading');
	`);
	return database;
}

describe("D1QuestionRepository citation provenance", () => {
	it("returns the same statement provenance for single and batch reads without exposing unmasked text", async () => {
		const database = openDatabase();
		try {
			const repository = new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			);
			const single = await repository.findConsultationPassage(
				"tenant",
				"statement",
			);
			const batch = await repository.findCitationSources("tenant", [
				{ kind: "consultationPassage", passageId: "statement" },
			]);
			expect(single).toMatchObject({
				speakerName: "Seller",
				speakerDepartment: "Sales",
				speakerPosition: "Representative",
				experienceYears: 5,
				addresseeName: "Accountant",
				recordedAt: "2026-01-01T10:00:00Z",
				confirmedByName: "Accountant",
				confirmedAt: "2026-01-02T10:00:00Z",
				quote: "■■■■ is private",
				trustSource: {
					kind: "statement",
					experienceYears: 5,
					speakerUserId: "seller",
					confirmedByUserId: "accountant",
				},
			});
			expect(batch.consultationPassages.get("statement")).toEqual(single);
		} finally {
			database.close();
		}
	});

	it("labels a participant addressee without exposing their name", async () => {
		const database = openDatabase();
		try {
			database.exec(
				"INSERT INTO consultation_participants (id, consultation_id, display_name, position) VALUES ('customer', 'meeting', 'Private name', 1); UPDATE consultation_passages SET addressee_user_id = NULL, addressee_participant_id = 'customer' WHERE id = 'statement'",
			);
			const repository = new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			);
			const source = await repository.findConsultationPassage(
				"tenant",
				"statement",
			);
			expect(source?.addresseeName).toBe("お客様");
			expect(JSON.stringify(source)).not.toContain("Private name");
		} finally {
			database.close();
		}
	});

	it("returns document provenance and missing values identically in single and batch reads", async () => {
		const database = openDatabase();
		try {
			const repository = new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			);
			const single = await repository.findReferencePassage("tenant", "section");
			const missing = await repository.findReferencePassage(
				"tenant",
				"missing-section",
			);
			const batch = await repository.findCitationSources("tenant", [
				{ kind: "referenceDocumentPassage", passageId: "section" },
				{ kind: "referenceDocumentPassage", passageId: "missing-section" },
				{ kind: "referenceDocumentPassage", passageId: "other-section" },
			]);
			expect(single).toMatchObject({
				version: "2",
				issuingDepartment: "Accounting",
				lastUpdatedAt: "2026-02-01",
				url: "https://example.test/expenses",
				heading: "Reimbursement",
				quote: "Submit an expense claim",
				trustSource: {
					kind: "document",
					isOfficial: null,
					isCurrentVersion: null,
				},
			});
			expect(missing).toMatchObject({
				version: null,
				issuingDepartment: null,
				lastUpdatedAt: null,
				url: null,
				heading: null,
				trustSource: {
					kind: "document",
					isOfficial: null,
					isCurrentVersion: null,
				},
			});
			expect(batch.referencePassages.get("section")).toEqual(single);
			expect(batch.referencePassages.get("missing-section")).toEqual(missing);
			expect(batch.referencePassages.has("other-section")).toBe(false);
			expect(
				await repository.findReferencePassage("tenant", "other-section"),
			).toBeNull();
		} finally {
			database.close();
		}
	});

	it("omits absent and cross-tenant user metadata in single and batch reads", async () => {
		const database = openDatabase();
		try {
			const repository = new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			);
			const missing = await repository.findConsultationPassage(
				"tenant",
				"missing",
			);
			const foreign = await repository.findConsultationPassage(
				"tenant",
				"foreign",
			);
			const batch = await repository.findCitationSources("tenant", [
				{ kind: "consultationPassage", passageId: "missing" },
				{ kind: "consultationPassage", passageId: "foreign" },
			]);
			expect(missing).toMatchObject({
				speakerPosition: null,
				experienceYears: null,
				addresseeName: null,
			});
			expect(foreign).toMatchObject({
				speakerName: null,
				speakerDepartment: null,
				speakerPosition: null,
				experienceYears: null,
				addresseeName: null,
				confirmedByName: null,
				trustSource: {
					kind: "statement",
					experienceYears: null,
					speakerUserId: null,
					confirmedByUserId: null,
				},
			});
			expect(batch.consultationPassages.get("missing")).toEqual(missing);
			expect(batch.consultationPassages.get("foreign")).toEqual(foreign);
		} finally {
			database.close();
		}
	});
});

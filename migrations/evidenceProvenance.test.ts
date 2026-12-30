import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function migration(name: string): string {
	return readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");
}

function existingDatabase(): DatabaseSync {
	const database = new DatabaseSync(":memory:");
	database.exec("PRAGMA foreign_keys = ON");
	for (const name of ["0001_foundation.sql", "0002_consultation.sql", "0003_permission_keys.sql", "0004_user_last_login.sql"]) {
		database.exec(migration(name));
	}
	database.exec(`
		INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2026-01-01');
		INSERT INTO organizations (id, tenant_id, name) VALUES ('sales', 'tenant', 'Sales');
		INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES
			('seller', 'tenant', 'Seller', 'seller@example.test', 'sales', '2026-01-01'),
			('colleague', 'tenant', 'Colleague', 'colleague@example.test', 'sales', '2026-01-01');
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at)
			VALUES ('consultation', 'tenant', 'sales', 'seller', 'Time tracking', '2026-01-01', 'registered', 'seller', '2026-01-01', '2029-01-01');
		INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at)
			VALUES ('recording', 'consultation', 'upload', 'recording', '2026-01-01', '2026-01-01');
		INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id)
			VALUES ('speech', 'consultation', 'recording', 1, 0, 1000, 'Expense reimbursement', 'Expense reimbursement', 'staff', 'seller');
		INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, status, content_type, created_by_user_id, created_at, updated_at)
			VALUES ('document', 'tenant', 'sales', 'Expense policy', 'procedure', 'valid', 'text/plain', 'seller', '2026-01-01', '2026-01-01');
		INSERT INTO reference_document_passages (id, reference_document_id, sequence, text)
			VALUES ('section', 'document', 1, 'Submit an expense claim');
	`);
	return database;
}

describe("evidence provenance migration", () => {
	it("preserves existing rows while providing compatible default and null values", () => {
		const database = existingDatabase();
		try {
			database.exec(migration("0005_evidence_provenance.sql"));
			expect(database.prepare("SELECT company_name, minimum_experience_years FROM tenants WHERE id = 'tenant'").get()).toMatchObject({ company_name: "Example", minimum_experience_years: 3 });
			expect(database.prepare("SELECT name, position, experience_start_year FROM users WHERE id = 'seller'").get()).toMatchObject({ name: "Seller", position: null, experience_start_year: null });
			expect(database.prepare("SELECT name, version, issuing_department, last_updated_at, url FROM reference_documents WHERE id = 'document'").get()).toMatchObject({ name: "Expense policy", version: null, issuing_department: null, last_updated_at: null, url: null });
			expect(database.prepare("SELECT text, heading FROM reference_document_passages WHERE id = 'section'").get()).toMatchObject({ text: "Submit an expense claim", heading: null });
			expect(database.prepare("SELECT text, masked_text, speaker_user_id, addressee_user_id FROM consultation_passages WHERE id = 'speech'").get()).toMatchObject({ text: "Expense reimbursement", masked_text: "Expense reimbursement", speaker_user_id: "seller", addressee_user_id: null });
		} finally {
			database.close();
		}
	});

	it("stores and retrieves evidence metadata and the configured threshold", () => {
		const database = existingDatabase();
		try {
			database.exec(migration("0005_evidence_provenance.sql"));
			database.exec(`
				UPDATE tenants SET minimum_experience_years = 5 WHERE id = 'tenant';
				UPDATE users SET position = 'Accountant', experience_start_year = 2020 WHERE id = 'colleague';
				UPDATE consultation_passages SET addressee_user_id = 'colleague' WHERE id = 'speech';
				UPDATE reference_documents SET version = '2', issuing_department = 'Accounting', last_updated_at = '2026-02-01', url = 'https://example.test/expenses' WHERE id = 'document';
				UPDATE reference_document_passages SET heading = 'Reimbursement' WHERE id = 'section';
			`);
			expect(database.prepare("SELECT minimum_experience_years FROM tenants WHERE id = 'tenant'").get()).toMatchObject({ minimum_experience_years: 5 });
			expect(database.prepare("SELECT position, experience_start_year FROM users WHERE id = 'colleague'").get()).toMatchObject({ position: "Accountant", experience_start_year: 2020 });
			expect(database.prepare("SELECT addressee_user_id FROM consultation_passages WHERE id = 'speech'").get()).toMatchObject({ addressee_user_id: "colleague" });
			expect(database.prepare("SELECT version, issuing_department, last_updated_at, url FROM reference_documents WHERE id = 'document'").get()).toMatchObject({ version: "2", issuing_department: "Accounting", last_updated_at: "2026-02-01", url: "https://example.test/expenses" });
			expect(database.prepare("SELECT heading FROM reference_document_passages WHERE id = 'section'").get()).toMatchObject({ heading: "Reimbursement" });
		} finally {
			database.close();
		}
	});
});

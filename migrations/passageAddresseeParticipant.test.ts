import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = (name: string) =>
	readFileSync(new URL(name, import.meta.url), "utf8");

describe("participant addressee migration", () => {
	it("preserves staff addressees and existing passages", () => {
		const database = new DatabaseSync(":memory:");
		try {
			database.exec("PRAGMA foreign_keys = ON");
			for (const name of ["0001_foundation.sql", "0002_consultation.sql", "0005_evidence_provenance.sql"]) database.exec(migration(name));
			database.exec(`
				INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2026-01-01');
				INSERT INTO organizations (id, tenant_id, name) VALUES ('org', 'tenant', 'Operations');
				INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user', 'tenant', 'Example User', 'user@example.test', 'org', '2026-01-01');
				INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at) VALUES ('consultation', 'tenant', 'org', 'user', 'Consultation', '2026-01-01', 'registered', 'user', '2026-01-01', '2029-01-01');
				INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES ('recording', 'consultation', 'upload', 'recording', '2026-01-01', '2026-01-01');
				INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, addressee_user_id) VALUES ('passage', 'consultation', 'recording', 1, 0, 1000, 'Original', 'Masked', 'user');
			`);
			database.exec(migration("0008_passage_addressee_participant.sql"));
			expect(database.prepare("SELECT text, masked_text, addressee_user_id, addressee_participant_id FROM consultation_passages").get()).toMatchObject({text: "Original", masked_text: "Masked", addressee_user_id: "user", addressee_participant_id: null});
			expect(() => database.exec("UPDATE consultation_passages SET addressee_participant_id = 'missing'" )).toThrow();
		} finally { database.close(); }
	});
});

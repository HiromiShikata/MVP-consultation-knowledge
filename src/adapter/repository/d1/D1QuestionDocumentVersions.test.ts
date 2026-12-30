import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { D1QuestionRepository } from "./D1QuestionRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

function openDatabase() {
	const db = new DatabaseSync(":memory:");
	db.exec("PRAGMA foreign_keys = ON");
	for (const migration of [
		"0001_foundation.sql",
		"0002_consultation.sql",
		"0003_permission_keys.sql",
		"0004_user_last_login.sql",
		"0005_evidence_provenance.sql",
		"0006_reference_document_kind.sql",
		"0008_passage_addressee_participant.sql",
	]) {
		db.exec(
			readFileSync(
				fileURLToPath(
					new URL(`../../../../migrations/${migration}`, import.meta.url),
				),
				"utf8",
			),
		);
	}
	db.exec(`
  INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2020-01-01');
  INSERT INTO organizations (id, tenant_id, name) VALUES ('org', 'tenant', 'Office');
  INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user', 'tenant', 'User', 'user@example.test', 'org', '2020-01-01');
  INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, document_kind, status, content_type, created_by_user_id, created_at, updated_at, version, previous_reference_document_id) VALUES
    ('old', 'tenant', 'org', 'First version', 'guide', 'internalPolicy', 'valid', 'text/plain', 'user', '2026-01-01', '2026-01-01', '1', NULL),
    ('new', 'tenant', 'org', 'Second version', 'guide', 'internalPolicy', 'valid', 'text/plain', 'user', '2026-02-01', '2026-02-01', '2', 'old'),
    ('independent', 'tenant', 'org', 'Another page', 'guide', 'officialPage', 'valid', 'text/plain', 'user', '2026-01-01', '2026-01-01', '1', NULL);
  INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES ('old-p', 'old', 1, 'Old content'), ('new-p', 'new', 1, 'New content'), ('independent-p', 'independent', 1, 'Other content');
  INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES ('old-p', 'model', '[1,0]'), ('new-p', 'model', '[1,0]'), ('independent-p', 'model', '[1,0]');
 `);
	return db;
}

describe("document version trust in question reads", () => {
	it.each([
		{ passageId: "old-p", isCurrentVersion: false },
		{ passageId: "new-p", isCurrentVersion: true },
		{ passageId: "independent-p", isCurrentVersion: true },
	])(
		"maps the same current version for candidate and citation $passageId",
		async ({ passageId, isCurrentVersion }) => {
			const db = openDatabase();
			try {
				const repository = new D1QuestionRepository(
					createNodeSqliteDatabase(db),
				);
				const candidate = (await repository.listCandidates("tenant")).find(
					(item) => item.passageId === passageId,
				);
				const single = await repository.findReferencePassage(
					"tenant",
					passageId,
				);
				const batch = await repository.findCitationSources("tenant", [
					{ kind: "referenceDocumentPassage", passageId },
				]);
				const trustSource = {
					kind: "document",
					isOfficial: true,
					isCurrentVersion,
				};
				expect(candidate).toMatchObject({ trustSource });
				expect(single).toMatchObject({ trustSource });
				expect(batch.referencePassages.get(passageId)).toEqual(single);
			} finally {
				db.close();
			}
		},
	);
});

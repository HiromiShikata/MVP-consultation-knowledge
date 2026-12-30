import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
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
		INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2020-01-01');
		INSERT INTO organizations (id, tenant_id, name) VALUES ('office', 'tenant', 'Office');
		INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user', 'tenant', 'User', 'user@example.test', 'office', '2020-01-01');
		INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, document_kind, status, content_type, created_by_user_id, created_at, updated_at) VALUES
			('policy', 'tenant', 'office', 'Policy', 'guide', 'internalPolicy', 'valid', 'text/plain', 'user', '2026-01-01', '2026-01-01'),
			('page', 'tenant', 'office', 'Page', 'guide', 'officialPage', 'valid', 'text/plain', 'user', '2026-01-01', '2026-01-01'),
			('other', 'tenant', 'office', 'Other', 'guide', 'other', 'valid', 'text/plain', 'user', '2026-01-01', '2026-01-01');
		INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES ('policy-passage', 'policy', 1, 'Policy content'), ('page-passage', 'page', 1, 'Page content'), ('other-passage', 'other', 1, 'Other content');
		INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES ('policy-passage', 'model', '[1,0]'), ('page-passage', 'model', '[1,0]'), ('other-passage', 'model', '[1,0]');
	`);
	return database;
}

describe("document kind in question evidence", () => {
	it("provides consistent official status in candidates and single and batch citation reads", async () => {
		const database = openDatabase();
		try {
			const repository = new D1QuestionRepository(
				createNodeSqliteDatabase(database),
			);
			const candidates = await repository.listCandidates("tenant");
			const cases = [
				{ passageId: "policy-passage", isOfficial: true },
				{ passageId: "page-passage", isOfficial: true },
				{ passageId: "other-passage", isOfficial: false },
			];
			const batch = await repository.findCitationSources(
				"tenant",
				cases.map(({ passageId }) => ({
					kind: "referenceDocumentPassage" as const,
					passageId,
				})),
			);
			for (const { passageId, isOfficial } of cases) {
				const single = await repository.findReferencePassage(
					"tenant",
					passageId,
				);
				expect(
					candidates.find((candidate) => candidate.passageId === passageId),
				).toMatchObject({ trustSource: { kind: "document", isOfficial } });
				expect(single).toMatchObject({
					trustSource: { kind: "document", isOfficial },
				});
				expect(batch.referencePassages.get(passageId)).toEqual(single);
			}
		} finally {
			database.close();
		}
	});
});

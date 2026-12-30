import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { D1RepositoryStatement } from "./D1RepositoryDatabase";
import { D1QuestionRepository } from "./D1QuestionRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

describe("D1QuestionRepository conflict persistence", () => {
	it("persists conflict pairs across reads and cascades them when the answer is deleted", async () => {
		const sqlite = new DatabaseSync(":memory:");
		try {
			sqlite.exec("PRAGMA foreign_keys = ON");
			const directory = fileURLToPath(
				new URL("../../../../migrations/", import.meta.url),
			);
			const migration0007 = readdirSync(directory).filter((name) =>
				/^0007_.*\.sql$/.test(name),
			);
			expect(migration0007).toHaveLength(1);
			for (const name of [
				"0001_foundation.sql",
				"0002_consultation.sql",
				"0005_evidence_provenance.sql",
				migration0007[0],
			]) {
				sqlite.exec(readFileSync(`${directory}/${name}`, "utf8"));
			}
			sqlite.exec(`
				INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2026-01-01');
				INSERT INTO organizations (id, tenant_id, name) VALUES ('org', 'tenant', 'Operations');
				INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user', 'tenant', 'Example User', 'user@example.test', 'org', '2026-01-01');
				INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, status, content_type, created_by_user_id, created_at, updated_at) VALUES ('document', 'tenant', 'org', 'Application guide', 'guide', 'valid', 'text/plain', 'user', '2026-01-01', '2026-01-01');
				INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES ('first', 'document', 1, 'Submit by month end.'), ('second', 'document', 2, 'Submit next month.');
			`);
			const database = createNodeSqliteDatabase(sqlite);
			const repository = new D1QuestionRepository({
				...database,
				batch: async (statements: D1RepositoryStatement[]) => {
					for (const statement of statements) await statement.run();
				},
			});
			const now = "2026-12-01T10:00:00.000Z";
			const citations = [
				{
					kind: "referenceDocumentPassage" as const,
					passageId: "first",
					rank: 1,
					score: 1,
				},
				{
					kind: "referenceDocumentPassage" as const,
					passageId: "second",
					rank: 2,
					score: 0.9,
				},
			];
			const conflicts: [string, string][] = [["first", "second"]];
			await repository.insertWithAnswer(
				{
					id: "question",
					tenantId: "tenant",
					askedByUserId: "user",
					text: "When is the deadline?",
					askedAt: now,
				},
				{
					questionId: "question",
					status: "answered",
					answerText: "The sources differ.",
					modelId: "model",
					answeredAt: now,
				},
				citations,
				[],
				conflicts,
			);
			const firstRead = await repository.findAnswer("question");
			expect(firstRead).toMatchObject({ citations, conflicts });
			expect(await repository.findAnswer("question")).toEqual(firstRead);
			expect(
				sqlite
					.prepare(
						"SELECT count(*) AS count FROM question_answer_evidence_conflicts",
					)
					.get(),
			).toMatchObject({ count: 1 });
			sqlite.exec(
				"DELETE FROM question_answer_reference_passages WHERE question_id = 'question'",
			);
			sqlite.exec(
				"DELETE FROM question_answers WHERE question_id = 'question'",
			);
			expect(
				sqlite
					.prepare(
						"SELECT count(*) AS count FROM question_answer_evidence_conflicts",
					)
					.get(),
			).toMatchObject({ count: 0 });
			expect(await repository.findAnswer("question")).toBeNull();
		} finally {
			sqlite.close();
		}
	});
});

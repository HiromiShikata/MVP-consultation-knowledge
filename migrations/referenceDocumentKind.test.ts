import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function migration(name: string): string {
	return readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");
}

describe("reference document kind migration", () => {
	it("preserves existing documents and passage relationships and accepts the new kinds", () => {
		const database = new DatabaseSync(":memory:");
		try {
			database.exec("PRAGMA foreign_keys = ON");
			for (const name of [
				"0001_foundation.sql",
				"0002_consultation.sql",
				"0003_permission_keys.sql",
				"0004_user_last_login.sql",
				"0005_evidence_provenance.sql",
			]) database.exec(migration(name));
			database.exec(`
				INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2026-01-01');
				INSERT INTO organizations (id, tenant_id, name) VALUES ('office', 'tenant', 'Office');
				INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user', 'tenant', 'User', 'user@example.test', 'office', '2026-01-01');
				INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, status, content_type, created_by_user_id, created_at, updated_at, version)
				VALUES ('existing', 'tenant', 'office', 'Policy', 'procedure', 'valid', 'text/plain', 'user', '2026-01-01', '2026-01-01', '1');
				INSERT INTO reference_document_passages (id, reference_document_id, sequence, text, heading) VALUES ('passage', 'existing', 1, 'Submit a claim', 'Claims');
				INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES ('passage', 'model', '[0.5]');
			`);
			database.exec("BEGIN");
			database.exec(migration("0006_reference_document_kind.sql"));
			database.exec("COMMIT");
			expect(database.prepare("SELECT name, version, document_kind FROM reference_documents WHERE id = 'existing'").get()).toMatchObject({ name: "Policy", version: "1", document_kind: null });
			expect(database.prepare("SELECT reference_document_id, text, heading FROM reference_document_passages WHERE id = 'passage'").get()).toMatchObject({ reference_document_id: "existing", text: "Submit a claim", heading: "Claims" });
			expect(database.prepare("SELECT model_id FROM reference_document_passage_embeddings WHERE passage_id = 'passage'").get()).toMatchObject({ model_id: "model" });
			expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
			const insert = database.prepare("INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, document_kind, status, content_type, created_by_user_id, created_at, updated_at) VALUES (?, 'tenant', 'office', ?, 'guide', ?, 'valid', 'text/plain', 'user', '2026-01-01', '2026-01-01')");
			for (const kind of ["internalPolicy", "officialPage", "other"]) insert.run(kind, kind, kind);
			expect(database.prepare("SELECT document_kind FROM reference_documents WHERE id IN ('internalPolicy', 'officialPage', 'other') ORDER BY document_kind").all().map((row) => row.document_kind)).toEqual(["internalPolicy", "officialPage", "other"]);
			expect(() => insert.run("invalid", "invalid", "invalid")).toThrow();
		} finally {
			database.close();
		}
	});
});

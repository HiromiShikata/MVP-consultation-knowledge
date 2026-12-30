import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import { createNodeSqliteDatabase } from "./d1/nodeSqliteDatabase";
import { D1ReferenceDocumentRepository } from "./referenceDocumentRepository";

const migration = (name: string) =>
	readFileSync(
		fileURLToPath(new URL(`../../../migrations/${name}`, import.meta.url)),
		"utf8",
	);

describe("reference document provenance persistence", () => {
	it.each([
		{
			name: "with metadata and heading",
			version: "v2",
			issuingDepartment: "総務部",
			lastUpdatedAt: "2026-12-01",
			url: "https://example.com/policy",
			heading: "申請方法",
		},
		{
			name: "without metadata or heading",
			version: null,
			issuingDepartment: null,
			lastUpdatedAt: null,
			url: null,
			heading: null,
		},
	])(
		"round trips $name",
		async ({ version, issuingDepartment, lastUpdatedAt, url, heading }) => {
			const sqlite = new DatabaseSync(":memory:");
			onTestFinished(() => sqlite.close());
			sqlite.exec(migration("0001_foundation.sql"));
			sqlite.exec(migration("0002_consultation.sql"));
			sqlite.exec(migration("0005_evidence_provenance.sql"));
			sqlite.exec(migration("0006_reference_document_kind.sql"));
			sqlite.exec(`
			INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant-a', '架空', 'example', '2026-12-01T00:00:00.000Z');
			INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES ('org-a', 'tenant-a', '本部', NULL);
			INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user-a', 'tenant-a', '担当者', 'user@example.com', 'org-a', '2026-12-01T00:00:00.000Z');
		`);
			const repository = new D1ReferenceDocumentRepository(
				createNodeSqliteDatabase(sqlite),
			);
			const document = {
				id: "doc-a",
				tenantId: "tenant-a",
				organizationId: "org-a",
				name: "経費の案内",
				kind: "estimate" as const,
				sharedToChildOrganizations: false,
				status: "valid" as const,
				contentType: "text/plain" as const,
				createdByUserId: "user-a",
				createdAt: "2026-12-01T00:00:00.000Z",
				updatedAt: "2026-12-01T00:00:00.000Z",
				version,
				issuingDepartment,
				lastUpdatedAt,
				url,
				previousReferenceDocumentId: null,
			};
			const passage = {
				id: "passage-a",
				referenceDocumentId: "doc-a",
				sequence: 1,
				text: "案内です。",
				heading,
			};
			await repository.insert({
				document,
				passages: [passage],
				embeddings: [],
			});
			expect(await repository.findById("tenant-a", "doc-a")).toEqual(document);
			expect(await repository.listByTenant("tenant-a")).toEqual([document]);
			expect(await repository.findById("tenant-b", "doc-a")).toBeNull();
			expect(await repository.listPassages("doc-a")).toEqual([passage]);
		},
	);
});

describe("reference document kind and version persistence", () => {
	it.each(["internalPolicy", "officialPage", "other"] as const)(
		"round trips linked %s documents",
		async (kind) => {
			const sqlite = new DatabaseSync(":memory:");
			onTestFinished(() => sqlite.close());
			for (const name of [
				"0001_foundation.sql",
				"0002_consultation.sql",
				"0005_evidence_provenance.sql",
				"0006_reference_document_kind.sql",
			])
				sqlite.exec(migration(name));
			sqlite.exec(`
				INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant-a', '架空', 'example', '2026-12-01T00:00:00.000Z');
				INSERT INTO organizations (id, tenant_id, name) VALUES ('org-a', 'tenant-a', '本部');
				INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user-a', 'tenant-a', '担当者', 'user@example.com', 'org-a', '2026-12-01T00:00:00.000Z');
			`);
			const repository = new D1ReferenceDocumentRepository(
				createNodeSqliteDatabase(sqlite),
			);
			const base = {
				tenantId: "tenant-a",
				organizationId: "org-a",
				kind,
				sharedToChildOrganizations: false,
				status: "valid" as const,
				contentType: "text/plain" as const,
				createdByUserId: "user-a",
				createdAt: "2026-12-01T00:00:00.000Z",
				updatedAt: "2026-12-01T00:00:00.000Z",
				issuingDepartment: null,
				lastUpdatedAt: null,
				url: null,
			};
			const earlier = {
				...base,
				id: "old",
				name: "旧版",
				version: "1",
				previousReferenceDocumentId: null,
			};
			const later = {
				...base,
				id: "new",
				name: "新版",
				version: "2",
				previousReferenceDocumentId: "old",
			};
			await repository.insert({
				document: earlier,
				passages: [],
				embeddings: [],
			});
			await repository.insert({
				document: later,
				passages: [],
				embeddings: [],
			});
			expect(await repository.findById("tenant-a", "old")).toEqual(earlier);
			expect(await repository.findById("tenant-a", "new")).toEqual(later);
			expect(await repository.listByTenant("tenant-a")).toEqual([
				later,
				earlier,
			]);
		},
	);
});

import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import type { ReferenceDocument } from "../../domain/consultation/types";
import type { D1BatchDatabase } from "./d1/D1ConsultationReviewRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./d1/D1RepositoryDatabase";
import { createNodeSqliteDatabase } from "./d1/nodeSqliteDatabase";
import { D1ReferenceDocumentRepository } from "./referenceDocumentRepository";

const migration = (name: string) =>
	readFileSync(
		fileURLToPath(new URL(`../../../migrations/${name}`, import.meta.url)),
		"utf8",
	);

const openRepository = () => {
	const sqlite = new DatabaseSync(":memory:");
	onTestFinished(() => sqlite.close());
	sqlite.exec(migration("0001_foundation.sql"));
	sqlite.exec(migration("0002_consultation.sql"));
	sqlite.exec(migration("0005_evidence_provenance.sql"));
	sqlite.exec(migration("0006_reference_document_kind.sql"));
	sqlite.exec(`
		INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant-sample-kintai', '勤怠サービス（見本）', 'sample-kintai', '2026-12-01T00:00:00.000Z');
		INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES ('org-head', 'tenant-sample-kintai', '本社', NULL);
		INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user-aoki', 'tenant-sample-kintai', '青木', 'aoki@example.com', 'org-head', '2026-12-01T00:00:00.000Z');
	`);
	return {
		sqlite,
		repository: new D1ReferenceDocumentRepository(
			createNodeSqliteDatabase(sqlite),
		),
	};
};

const document: ReferenceDocument = {
	id: "rd-1",
	tenantId: "tenant-sample-kintai",
	organizationId: "org-head",
	name: "勤怠クラウド料金案内",
	kind: "estimate",
	sharedToChildOrganizations: true,
	status: "valid",
	contentType: "text/markdown",
	createdByUserId: "user-aoki",
	createdAt: "2026-12-29T00:00:00.000Z",
	updatedAt: "2026-12-29T00:00:00.000Z",
	version: null,
	issuingDepartment: null,
	lastUpdatedAt: null,
	url: null,
	previousReferenceDocumentId: null,
};

const passages = [
	{ id: "rd-1-p2", referenceDocumentId: "rd-1", sequence: 2, text: "二段目" },
	{ id: "rd-1-p1", referenceDocumentId: "rd-1", sequence: 1, text: "一段目" },
];

const embeddings = [
	{
		passageId: "rd-1-p1",
		modelId: "@cf/google/embeddinggemma-2",
		vector: [0.5, 0],
	},
	{
		passageId: "rd-1-p2",
		modelId: "@cf/google/embeddinggemma-2",
		vector: [0, 1],
	},
];

describe("D1ReferenceDocumentRepository", () => {
	it.each([
		{
			name: "stores the document with its passages and embeddings",
			run: (repository: D1ReferenceDocumentRepository) =>
				repository.insert({ document, passages, embeddings }),
		},
	])("$name and reads them back", async ({ run }) => {
		const { sqlite, repository } = openRepository();
		await run(repository);
		expect(await repository.findById("tenant-sample-kintai", "rd-1")).toEqual(
			document,
		);
		expect(await repository.findById("tenant-other", "rd-1")).toBeNull();
		expect(await repository.listByTenant("tenant-sample-kintai")).toEqual([
			document,
		]);
		expect(await repository.listPassages("rd-1")).toEqual([
			{ ...passages[1], heading: null },
			{ ...passages[0], heading: null },
		]);
		const stored = sqlite
			.prepare(
				"SELECT passage_id, model_id, vector_json FROM reference_document_passage_embeddings ORDER BY passage_id",
			)
			.all();
		expect(stored).toEqual([
			{
				passage_id: "rd-1-p1",
				model_id: "@cf/google/embeddinggemma-2",
				vector_json: "[0.5,0]",
			},
			{
				passage_id: "rd-1-p2",
				model_id: "@cf/google/embeddinggemma-2",
				vector_json: "[0,1]",
			},
		]);
	});

	it("removes every row it wrote when a passage insert fails", async () => {
		const { sqlite, repository } = openRepository();
		const duplicateSequence = [
			...passages,
			{ id: "rd-1-p3", referenceDocumentId: "rd-1", sequence: 2, text: "重複" },
		];
		await expect(
			repository.insert({
				document,
				passages: duplicateSequence,
				embeddings: [],
			}),
		).rejects.toThrow();
		expect(
			sqlite.prepare("SELECT COUNT(*) AS n FROM reference_documents").get(),
		).toEqual({ n: 0 });
		expect(
			sqlite
				.prepare("SELECT COUNT(*) AS n FROM reference_document_passages")
				.get(),
		).toEqual({ n: 0 });
	});

	it("removes every row it wrote when an embedding insert fails", async () => {
		const { sqlite, repository } = openRepository();
		await expect(
			repository.insert({
				document,
				passages,
				embeddings: [
					...embeddings,
					{ passageId: "missing-passage", modelId: "m", vector: [1] },
				],
			}),
		).rejects.toThrow();
		expect(
			sqlite
				.prepare(
					"SELECT COUNT(*) AS n FROM reference_document_passage_embeddings",
				)
				.get(),
		).toEqual({ n: 0 });
		expect(
			sqlite
				.prepare("SELECT COUNT(*) AS n FROM reference_document_passages")
				.get(),
		).toEqual({ n: 0 });
		expect(
			sqlite.prepare("SELECT COUNT(*) AS n FROM reference_documents").get(),
		).toEqual({ n: 0 });
	});
});

const countedDatabase = (inner: D1RepositoryDatabase) => {
	const calls = { run: 0, batch: 0 };
	let batching = false;
	const wrap = (statement: D1RepositoryStatement): D1RepositoryStatement => ({
		...statement,
		bind: (...values: unknown[]) => wrap(statement.bind(...values)),
		run: async () => {
			if (!batching) calls.run += 1;
			return statement.run();
		},
	});
	const database: D1BatchDatabase = {
		prepare: (query) => wrap(inner.prepare(query)),
		batch: async (statements) => {
			calls.batch += 1;
			batching = true;
			try {
				const results = [];
				for (const statement of statements) results.push(await statement.run());
				return results;
			} finally {
				batching = false;
			}
		},
	};
	return { database, calls };
};

describe("D1ReferenceDocumentRepository database calls", () => {
	it("saves the largest document in a bounded number of database calls", async () => {
		const { sqlite } = openRepository();
		const counted = countedDatabase(createNodeSqliteDatabase(sqlite));
		const repository = new D1ReferenceDocumentRepository(counted.database);
		const largestPassages = Array.from({ length: 1250 }, (_, index) => ({
			id: `rd-largest-p${index + 1}`,
			referenceDocumentId: "rd-largest",
			sequence: index + 1,
			text: "あ".repeat(800),
		}));
		await repository.insert({
			document: { ...document, id: "rd-largest" },
			passages: largestPassages,
			embeddings: largestPassages.map((passage) => ({
				passageId: passage.id,
				modelId: "@cf/google/embeddinggemma-2",
				vector: [0.5, 0],
			})),
		});
		expect(
			sqlite
				.prepare(
					"SELECT COUNT(*) AS count FROM reference_document_passage_embeddings WHERE passage_id LIKE 'rd-largest-p%'",
				)
				.get(),
		).toEqual({ count: 1250 });
		expect(counted.calls.run).toBe(0);
		expect(counted.calls.batch).toBeLessThanOrEqual(30);
	});
});

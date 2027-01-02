import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { questionAsk } from "../../../domain/usecase/questionAsk";
import {
	callerOf,
	inMemoryQuestionPorts,
	stubConsultationAi,
} from "../../../domain/usecase/questionTestDoubles";
import type { QuestionCaller } from "../../../domain/usecase/questionPorts";
import type { OrganizationViewScope } from "../../../domain/consultation/consultationVisibility";
import { createD1QuestionRepositories } from "./D1QuestionRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

const migrationsDirectory = fileURLToPath(
	new URL("../../../../migrations", import.meta.url),
);

// Uses the same visibility fixtures as D1EvidenceCandidateSearch.test.ts.
const seedSql = `
	INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2020-01-01');
	INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES
		('sales', 'tenant', 'Sales', NULL), ('sales-child', 'tenant', 'Sales child', 'sales');
	INSERT INTO users (id, tenant_id, name, email, organization_id, created_at, experience_start_year) VALUES
		('seller', 'tenant', 'Seller', 'seller@example.test', 'sales', '2020-01-01', 2021),
		('reviewer', 'tenant', 'Accountant', 'accountant@example.test', 'sales-child', '2020-01-01', NULL);
	INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id) VALUES
		('c-confirmed', 'tenant', 'sales', 'seller', 'Time tracking sale', '2026-01-01T00:30:00+09:00', 'confirmed', 'seller', '2025-12-01', '2030-01-01', '2026-01-02', 'reviewer');
	INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES
		('rec-confirmed', 'c-confirmed', 'upload', 'recording', '2026-01-01', '2026-01-01');
	INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id) VALUES
		('p-confirmed-1', 'c-confirmed', 'rec-confirmed', 1, 0, 1000, 'Expense process', 'Expense process', 'staff', 'seller');
	INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES
		('p-confirmed-1', 'c-confirmed', 'model', '[1,0]');
	INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, shared_to_child_organizations, status, content_type, created_by_user_id, created_at, updated_at, url) VALUES
		('d-valid', 'tenant', 'sales', 'Expense procedure', 'procedure', 0, 'valid', 'text/plain', 'seller', '2026-01-01', '2026-01-01', NULL),
		('d-shared', 'tenant', 'sales', 'Shared guide', 'guide', 1, 'valid', 'text/plain', 'seller', '2026-01-01', '2026-01-01', NULL);
	INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES
		('r-valid-1', 'd-valid', 1, 'Submit an expense claim'),
		('r-shared-1', 'd-shared', 1, 'Shared guide text');
	INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES
		('r-valid-1', 'model', '[1,0]'), ('r-shared-1', 'model', '[1,0]');
`;

function openDatabase(): DatabaseSync {
	const database = new DatabaseSync(":memory:");
	database.exec("PRAGMA foreign_keys = ON");
	for (const name of readdirSync(migrationsDirectory)
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(readFileSync(join(migrationsDirectory, name), "utf8"));
	database.exec(seedSql);
	return database;
}

const scopeOf = (...organizationIds: string[]): OrganizationViewScope => ({
	kind: "organizations",
	organizationIds,
});

const organizations = [
	{ id: "sales", tenantId: "tenant", name: "Sales", parentId: null },
	{
		id: "sales-child",
		tenantId: "tenant",
		name: "Sales child",
		parentId: "sales",
	},
];

async function evidenceIdsSentToAi(
	database: DatabaseSync,
	caller: QuestionCaller,
): Promise<string[]> {
	const { ai } = stubConsultationAi({
		answer: async (input) => {
			evidenceIds.push(...input.evidence.map((item) => item.id));
			return {
				status: "ok",
				answerable: false,
				answerText: null,
				citedEvidenceIds: [],
			};
		},
	});
	const evidenceIds: string[] = [];
	const base = inMemoryQuestionPorts({ ai });
	const ports = {
		...base.ports,
		evidence: createD1QuestionRepositories(createNodeSqliteDatabase(database))
			.evidence,
	};
	await questionAsk(ports, caller, {
		questionId: "question-1",
		text: "経費は?",
	});
	return evidenceIds;
}

describe("questionAsk with the D1 candidate repository", () => {
	it("sends only the evidence the org-limited caller may view", async () => {
		const database = openDatabase();
		try {
			const ids = await evidenceIdsSentToAi(
				database,
				callerOf({
					tenantId: "tenant",
					userId: "reviewer",
					askScope: scopeOf("sales-child"),
					organizations,
					canViewScreenCaptures: false,
				}),
			);
			expect(ids).not.toContain("r-valid-1");
			expect(ids).not.toContain("p-confirmed-1");
			expect(ids).toContain("r-shared-1");
		} finally {
			database.close();
		}
	});

	it("sends the all-scope caller the evidence of every valid source", async () => {
		const database = openDatabase();
		try {
			const ids = await evidenceIdsSentToAi(
				database,
				callerOf({ tenantId: "tenant", userId: "reviewer", organizations }),
			);
			expect(ids).toContain("r-valid-1");
			expect(ids).toContain("p-confirmed-1");
		} finally {
			database.close();
		}
	});
});

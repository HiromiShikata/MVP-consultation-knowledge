import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type {
	AnswerCitation,
	Question,
	QuestionAnswer,
} from "../../../domain/consultation/types";
import type { QuestionAiUsageRecord } from "../../../domain/usecase/questionPorts";
import { D1QuestionRepository } from "./D1QuestionRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import type { D1BatchDatabase } from "./D1ConsultationReviewRepository";
import type { D1RepositoryStatement } from "./D1RepositoryDatabase";

const migration = (name: string) =>
	readFileSync(
		fileURLToPath(new URL(`../../../../migrations/${name}`, import.meta.url)),
		"utf8",
	);

const NOW = "2026-12-29T01:00:00.000Z";
const TENANT = "tenant-sample-kintai";

function openDatabase() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec("PRAGMA foreign_keys = ON");
	sqlite.exec(migration("0001_foundation.sql"));
	sqlite.exec(migration("0002_consultation.sql"));
	sqlite.exec(migration("0005_evidence_provenance.sql"));
	sqlite.exec(migration("0006_reference_document_kind.sql"));
	sqlite.exec(migration("0007_question_evidence_conflicts.sql"));
	sqlite.exec(migration("0008_passage_addressee_participant.sql"));
	const database = createNodeSqliteDatabase(sqlite);
	const batching = {
		...database,
		batch: async (statements: D1RepositoryStatement[]) => {
			for (const statement of statements) await statement.run();
		},
	};
	return { sqlite, database: batching };
}

function seed(sqlite: DatabaseSync) {
	sqlite.exec(`
		INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES ('${TENANT}', '勤怠サービス（見本）', 'sample-kintai', 'active', '${NOW}');
		INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES ('tenant-other', '別会社', 'other', 'active', '${NOW}');
		INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES ('org-honsha', '${TENANT}', '本社', NULL);
		INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES ('org-nishi', '${TENANT}', '西支店', NULL);
		INSERT INTO users (id, tenant_id, name, email, status, organization_id, created_at) VALUES ('user-aoki', '${TENANT}', '青木', 'aoki@example.com', 'active', 'org-honsha', '${NOW}');
		INSERT INTO users (id, tenant_id, name, email, status, organization_id, created_at) VALUES ('user-nishimura', '${TENANT}', '西村', 'nishimura@example.com', 'active', 'org-honsha', '${NOW}');
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id, purged_at)
			VALUES ('consultation-1', '${TENANT}', 'org-honsha', 'user-aoki', '開始時期・勤怠データ移行・価格相談', '${NOW}', 'confirmed', 'user-aoki', '${NOW}', '2030-01-01T00:00:00.000Z', '${NOW}', 'user-nishimura', NULL);
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id, purged_at)
			VALUES ('consultation-purged', '${TENANT}', 'org-honsha', 'user-aoki', '削除済みの相談', '${NOW}', 'confirmed', 'user-aoki', '${NOW}', '2030-01-01T00:00:00.000Z', '${NOW}', 'user-nishimura', '${NOW}');
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at, confirmed_at, confirmed_by_user_id, purged_at)
			VALUES ('consultation-draft', '${TENANT}', 'org-honsha', 'user-aoki', '確認前の相談', '${NOW}', 'awaitingReview', 'user-aoki', '${NOW}', '2030-01-01T00:00:00.000Z', NULL, NULL, NULL);
		INSERT INTO consultation_participants (id, consultation_id, display_name, position) VALUES ('participant-1', 'consultation-1', '顧客 担当A', 1);
		INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at) VALUES ('recording-1', 'consultation-1', 'upload', 'recording', '${NOW}', '${NOW}');
		INSERT INTO consultation_screen_captures (recording_id, sequence, offset_ms, byte_size, object_key) VALUES ('recording-1', 1, 0, 100, 'k1');
		INSERT INTO consultation_screen_captures (recording_id, sequence, offset_ms, byte_size, object_key) VALUES ('recording-1', 2, 15000, 100, 'k2');
		INSERT INTO consultation_screen_captures (recording_id, sequence, offset_ms, byte_size, object_key) VALUES ('recording-1', 3, 30000, 100, 'k3');
		INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_participant_id, speaker_user_id)
			VALUES ('cp-1', 'consultation-1', 'recording-1', 1, 18000, 21000, 'お子様は保護者の隣が安心です', 'お子様は保護者の隣が安心です', 'participant', 'participant-1', NULL);
		INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_participant_id, speaker_user_id)
			VALUES ('cp-2', 'consultation-1', 'recording-1', 2, 3600000, 3603000, '通路側だと移動もしやすいです', '通路側だと移動もしやすいです', 'staff', NULL, 'user-nishimura');
		INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_participant_id, speaker_user_id)
			VALUES ('cp-purged', 'consultation-purged', 'recording-1', 3, 0, 1000, '削除済み', '削除済み', NULL, NULL, NULL);
		INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES ('cp-1', 'consultation-1', 'm', '[1,0]');
		INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES ('cp-2', 'consultation-1', 'm', '[0,1]');
		INSERT INTO consultation_passage_embeddings (passage_id, consultation_id, model_id, vector_json) VALUES ('cp-purged', 'consultation-purged', 'm', '[1,0]');
		INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, shared_to_child_organizations, status, content_type, created_by_user_id, created_at, updated_at)
			VALUES ('doc-1', '${TENANT}', 'org-honsha', '勤怠クラウド料金案内', 'estimate', 1, 'valid', 'text/plain', 'user-aoki', '${NOW}', '${NOW}');
		INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, shared_to_child_organizations, status, content_type, created_by_user_id, created_at, updated_at)
			VALUES ('doc-pending', '${TENANT}', 'org-honsha', '更新待ちの案内', 'guide', 0, 'pendingUpdate', 'text/plain', 'user-aoki', '${NOW}', '${NOW}');
		INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES ('rd-1', 'doc-1', 1, '変更期限は三日前の正午です');
		INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES ('rd-pending', 'doc-pending', 1, '更新待ちの本文');
		INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES ('rd-1', 'm', '[0.5,0.5]');
		INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES ('rd-pending', 'm', '[1,0]');
	`);
}

const question = (
	id: string,
	askedBy = "user-aoki",
	text = `質問 ${id}`,
): Question => ({
	id,
	tenantId: TENANT,
	askedByUserId: askedBy,
	text,
	askedAt: NOW,
});

describe("D1QuestionRepository", () => {
	it("lists only confirmed, unpurged consultation passages and valid reference passages as evidence", async () => {
		const { sqlite, database } = openDatabase();
		seed(sqlite);
		const candidates = await new D1QuestionRepository(database).listCandidates(
			TENANT,
		);
		expect(candidates.map((candidate) => candidate.passageId).sort()).toEqual([
			"cp-1",
			"cp-2",
			"rd-1",
		]);
		const reference = candidates.find(
			(candidate) => candidate.passageId === "rd-1",
		);
		expect(reference).toMatchObject({
			kind: "referenceDocumentPassage",
			sharedToChildOrganizations: true,
			vector: [0.5, 0.5],
			parentId: "doc-1",
			recordedAt: NOW,
		});
		expect(
			candidates.find((candidate) => candidate.passageId === "cp-1"),
		).toMatchObject({ parentId: "consultation-1", recordedAt: NOW });
		expect(
			candidates.find((candidate) => candidate.passageId === "cp-1"),
		).toMatchObject({
			kind: "consultationPassage",
			consultationTitle: "開始時期・勤怠データ移行・価格相談",
			assigneeUserId: "user-aoki",
			vector: [1, 0],
		});
	});

	it("rejects a stored embedding that is not a number array", async () => {
		const { sqlite, database } = openDatabase();
		seed(sqlite);
		sqlite.exec(
			`UPDATE consultation_passage_embeddings SET vector_json = '{"x":1}' WHERE passage_id = 'cp-1'`,
		);
		await expect(
			new D1QuestionRepository(database).listCandidates(TENANT),
		).rejects.toThrow("stored embedding is not a number array");
	});

	it("reads the speaker, the time and the latest screen at or before the passage", async () => {
		const { sqlite, database } = openDatabase();
		seed(sqlite);
		const repository = new D1QuestionRepository(database);
		expect(await repository.findConsultationPassage(TENANT, "cp-1")).toEqual({
			passageId: "cp-1",
			consultationId: "consultation-1",
			consultationTitle: "開始時期・勤怠データ移行・価格相談",
			organizationId: "org-honsha",
			assigneeUserId: "user-aoki",
			startMs: 18000,
			speakerName: "顧客 担当A",
			speakerDepartment: null,
			speakerPosition: null,
			experienceYears: null,
			addresseeName: null,
			recordedAt: NOW,
			confirmedByName: "西村",
			confirmedAt: NOW,
			trustSource: {
				kind: "statement",
				experienceYears: null,
				speakerUserId: null,
				confirmedByUserId: "user-nishimura",
			},
			quote: "お子様は保護者の隣が安心です",
			screenCapture: {
				recordingId: "recording-1",
				sequence: 2,
				offsetMs: 15000,
			},
		});
		expect(
			(await repository.findConsultationPassage(TENANT, "cp-2"))?.speakerName,
		).toBe("西村");
		expect(
			(await repository.findConsultationPassage(TENANT, "cp-2"))?.screenCapture,
		).toEqual({
			recordingId: "recording-1",
			sequence: 3,
			offsetMs: 30000,
		});
	});

	it("does not return purged consultations or passages of another tenant", async () => {
		const { sqlite, database } = openDatabase();
		seed(sqlite);
		const repository = new D1QuestionRepository(database);
		expect(
			await repository.findConsultationPassage(TENANT, "cp-purged"),
		).toBeNull();
		expect(
			await repository.findConsultationPassage("tenant-other", "cp-1"),
		).toBeNull();
		expect(
			await repository.findReferencePassage("tenant-other", "rd-1"),
		).toBeNull();
	});

	it("reads a reference passage with its document name and sharing flag", async () => {
		const { sqlite, database } = openDatabase();
		seed(sqlite);
		expect(
			await new D1QuestionRepository(database).findReferencePassage(
				TENANT,
				"rd-1",
			),
		).toEqual({
			passageId: "rd-1",
			referenceDocumentId: "doc-1",
			name: "勤怠クラウド料金案内",
			organizationId: "org-honsha",
			sharedToChildOrganizations: true,
			sequence: 1,
			version: null,
			issuingDepartment: null,
			lastUpdatedAt: null,
			url: null,
			heading: null,
			trustSource: {
				kind: "document",
				isCurrentVersion: null,
				isOfficial: null,
			},
			quote: "変更期限は三日前の正午です",
		});
	});

	it("saves a question, its answer, both kinds of citations and usage together, then reads them back", async () => {
		const { sqlite, database } = openDatabase();
		seed(sqlite);
		const repository = new D1QuestionRepository(database);
		const answer: QuestionAnswer = {
			questionId: "q-1",
			status: "answered",
			answerText: "保護者の隣です。",
			modelId: "fixture:answer-model",
			answeredAt: NOW,
		};
		const citations: AnswerCitation[] = [
			{ kind: "consultationPassage", passageId: "cp-1", rank: 1, score: 0.9 },
			{
				kind: "referenceDocumentPassage",
				passageId: "rd-1",
				rank: 2,
				score: 0.5,
			},
		];
		const usage: QuestionAiUsageRecord[] = [
			{
				id: "u-1",
				tenantId: TENANT,
				operation: "embedding",
				modelId: "fixture:embedding-model",
				questionId: "q-1",
				inputUnits: 6,
				outputUnits: 0,
				createdAt: NOW,
			},
		];
		await repository.insertWithAnswer(
			question("q-1"),
			answer,
			citations,
			usage,
		);

		expect(await repository.findById(TENANT, "q-1")).toEqual(question("q-1"));
		expect(await repository.findById("tenant-other", "q-1")).toBeNull();
		expect(await repository.findAnswer("q-1")).toEqual({ answer, citations });
		expect(await repository.findAnswer("q-missing")).toBeNull();
		const usageRows = sqlite
			.prepare(
				"SELECT operation, model_id, question_id, consultation_id FROM ai_usage_records WHERE question_id = 'q-1'",
			)
			.all();
		expect(usageRows).toEqual([
			{
				operation: "embedding",
				model_id: "fixture:embedding-model",
				question_id: "q-1",
				consultation_id: null,
			},
		]);
	});

	it("lists the asker's questions newest first with pages and the answer status", async () => {
		const { sqlite, database } = openDatabase();
		seed(sqlite);
		const repository = new D1QuestionRepository(database);
		await repository.insertWithAnswer(
			question("q-1", "user-aoki", "取込順"),
			{
				questionId: "q-1",
				status: "answered",
				answerText: "保護者の隣です。",
				modelId: null,
				answeredAt: NOW,
			},
			[{ kind: "consultationPassage", passageId: "cp-1", rank: 1, score: 0.9 }],
			[],
		);
		await repository.insertWithAnswer(
			question("q-2", "user-aoki", "利用料"),
			{
				questionId: "q-2",
				status: "noEvidence",
				answerText: null,
				modelId: null,
				answeredAt: NOW,
			},
			[],
			[],
		);
		await repository.insertWithAnswer(
			question("q-3", "user-nishimura", "他人"),
			{
				questionId: "q-3",
				status: "noEvidence",
				answerText: null,
				modelId: null,
				answeredAt: NOW,
			},
			[],
			[],
		);
		const firstPage = await repository.listByAsker(TENANT, "user-aoki", 1, 0);
		expect(firstPage.total).toBe(2);
		expect(firstPage.items).toEqual([
			{
				question: question("q-1", "user-aoki", "取込順"),
				answerStatus: "answered",
				answerText: "保護者の隣です。",
			},
		]);
		const secondPage = await repository.listByAsker(TENANT, "user-aoki", 1, 1);
		expect(
			secondPage.items.map((row) => [row.question.id, row.answerStatus]),
		).toEqual([["q-2", "noEvidence"]]);
	});

	it("reports a question whose answer row was removed by purge as having no answer", async () => {
		const { sqlite, database } = openDatabase();
		seed(sqlite);
		const repository = new D1QuestionRepository(database);
		await repository.insertWithAnswer(
			question("q-1"),
			{
				questionId: "q-1",
				status: "answered",
				answerText: "x",
				modelId: null,
				answeredAt: NOW,
			},
			[{ kind: "consultationPassage", passageId: "cp-1", rank: 1, score: 0.9 }],
			[],
		);
		sqlite.exec(
			"DELETE FROM question_answer_consultation_passages WHERE question_id = 'q-1'",
		);
		sqlite.exec("DELETE FROM question_answers WHERE question_id = 'q-1'");
		expect(await repository.findAnswer("q-1")).toBeNull();
		expect(await repository.findById(TENANT, "q-1")).toEqual(question("q-1"));
	});
});

describe("D1QuestionRepository batch lookups", () => {
	const savedAnswer = (sqlite: DatabaseSync, database: D1BatchDatabase) => {
		seed(sqlite);
		const repository = new D1QuestionRepository(database);
		return repository.insertWithAnswer(
			question("q-1"),
			{
				questionId: "q-1",
				status: "answered",
				answerText: "保護者の隣です。",
				modelId: "fixture:answer-model",
				answeredAt: NOW,
			},
			[
				{ kind: "consultationPassage", passageId: "cp-1", rank: 1, score: 0.9 },
				{
					kind: "referenceDocumentPassage",
					passageId: "rd-1",
					rank: 2,
					score: 0.5,
				},
			],
			[],
		);
	};

	it("finds the stored answer and citations of each id, and omits ids without an answer", async () => {
		const { sqlite, database } = openDatabase();
		await savedAnswer(sqlite, database);
		const repository = new D1QuestionRepository(database);
		const found = await repository.findAnswers(["q-1", "q-missing"]);
		expect([...found.keys()]).toEqual(["q-1"]);
		expect(found.get("q-1")).toEqual(await repository.findAnswer("q-1"));
	});

	it("finds consultation and reference sources in batch and omits the purged and missing ones", async () => {
		const { sqlite, database } = openDatabase();
		await savedAnswer(sqlite, database);
		const repository = new D1QuestionRepository(database);
		const sources = await repository.findCitationSources(TENANT, [
			{ kind: "consultationPassage", passageId: "cp-1" },
			{ kind: "consultationPassage", passageId: "cp-purged" },
			{ kind: "referenceDocumentPassage", passageId: "rd-1" },
			{ kind: "referenceDocumentPassage", passageId: "rd-missing" },
		]);
		expect(sources.consultationPassages.get("cp-1")).toEqual(
			await repository.findConsultationPassage(TENANT, "cp-1"),
		);
		expect(sources.referencePassages.get("rd-1")).toEqual(
			await repository.findReferencePassage(TENANT, "rd-1"),
		);
		expect(sources.consultationPassages.has("cp-purged")).toBe(false);
		expect(sources.referencePassages.has("rd-missing")).toBe(false);
	});

	it("issues a fixed number of statements for a page, not one per id", async () => {
		const { sqlite, database } = openDatabase();
		await savedAnswer(sqlite, database);
		let statements = 0;
		const counted = {
			...database,
			prepare: (sql: string) => {
				statements += 1;
				return database.prepare(sql);
			},
		};
		const repository = new D1QuestionRepository(counted);
		const ids = ["q-1", "q-2", "q-3", "q-4", "q-5"];
		await repository.findAnswers(ids);
		const answerStatements = statements;
		statements = 0;
		await repository.findCitationSources(TENANT, [
			{ kind: "consultationPassage", passageId: "cp-1" },
			{ kind: "referenceDocumentPassage", passageId: "rd-1" },
			{ kind: "consultationPassage", passageId: "cp-2" },
		]);
		expect(answerStatements).toBeLessThanOrEqual(1);
		expect(statements).toBeLessThanOrEqual(2);
	});
});

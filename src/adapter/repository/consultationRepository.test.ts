import { beforeEach, describe, expect, it } from "vitest";
import {
	createConsultationAppHarness,
	ids,
	sessionTokens,
} from "../endpoint/rest/consultationAppHarness";
import { D1ConsultationRepository } from "./consultationRepository";

let harness: ReturnType<typeof createConsultationAppHarness>;
let repository: D1ConsultationRepository;

function createD1CompatibleDatabase() {
	return {
		prepare(query: string) {
			const statement = harness.db.prepare(query);
			return {
				bind(...values: unknown[]) {
					const bound = statement.bind(...values);
					return {
						all: bound.all,
						first: bound.first,
						run: async () => {
							const result = (await bound.run()) as { changes?: number };
							return { meta: { changes: result.changes ?? 0 } };
						},
					};
				},
			};
		},
	};
}

function seedExpiredConsultation(retentionUntilAt: string) {
	const sql = harness.sqlite;
	sql.exec(`
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, confirmed_at, confirmed_by_user_id, created_by_user_id, created_at, retention_until_at)
		  VALUES ('c-old', '${ids.tenant}', '${ids.headDesk}', '${ids.aoki}', '古い相談', '2025-01-01T00:00:00.000Z', 'confirmed', '2025-01-01T00:05:00.000Z', '${ids.aoki}', '${ids.aoki}', '2025-01-01T00:00:00.000Z', '${retentionUntilAt}');
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at)
		  VALUES ('c-live', '${ids.tenant}', '${ids.headDesk}', '${ids.aoki}', '保存中の相談', '2025-01-01T00:00:00.000Z', 'registered', '${ids.aoki}', '2025-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z');
		INSERT INTO consultation_recordings (id, consultation_id, source, status, microphone, capture_source, started_at, last_received_at, ended_at, duration_ms)
		  VALUES ('r-old', 'c-old', 'live', 'saved', 'builtin', 'fullScreen', '2025-01-01T00:00:00.000Z', '2025-01-01T00:00:00.000Z', '2025-01-01T00:01:00.000Z', 60000);
		INSERT INTO consultation_recording_chunks (recording_id, sequence, byte_size, sha256, object_key) VALUES ('r-old', 1, 1920044, '${"a".repeat(64)}', 'tenants/x/audio/1.wav');
		INSERT INTO consultation_screen_captures (recording_id, sequence, offset_ms, byte_size, object_key) VALUES ('r-old', 1, 0, 100, 'tenants/x/screen/1.jpg');
		INSERT INTO consultation_passages (id, consultation_id, recording_id, sequence, start_ms, end_ms, text, masked_text, speaker_kind, speaker_user_id)
		  VALUES ('p-old', 'c-old', 'r-old', 1, 0, 1000, '北川様', '■■■様', 'staff', '${ids.aoki}');
		INSERT INTO consultation_passage_masks (id, passage_id, start_char, end_char, kind, source, decision) VALUES ('m-old', 'p-old', 0, 2, 'personName', 'ai', 'accepted');
		INSERT INTO consultation_summaries (consultation_id, source, updated_at) VALUES ('c-old', 'staff', '2025-01-01T00:00:00.000Z');
		INSERT INTO questions (id, tenant_id, asked_by_user_id, text, asked_at) VALUES ('q-old', '${ids.tenant}', '${ids.aoki}', '取込順は', '2026-12-01T00:00:00.000Z');
		INSERT INTO question_answers (question_id, status, answer_text, model_id, answered_at) VALUES ('q-old', 'answered', '回答', 'fixture', '2026-12-01T00:00:00.000Z');
		INSERT INTO question_answer_consultation_passages (question_id, passage_id, rank, score) VALUES ('q-old', 'p-old', 1, 0.5);
		INSERT INTO ai_usage_records (id, tenant_id, operation, model_id, consultation_id, input_units, output_units, created_at) VALUES ('u-old', '${ids.tenant}', 'summary', 'fixture:x', 'c-old', 1, 1, '2025-01-01T00:00:00.000Z');
	`);
}

beforeEach(async () => {
	harness = createConsultationAppHarness();
	await harness.seed();
	repository = new D1ConsultationRepository(harness.db);
});

describe("D1ConsultationRepository purge", () => {
	it("lists only expired consultations and their object keys", async () => {
		seedExpiredConsultation("2026-01-01T00:00:00.000Z");
		const expired = await repository.consultations.listExpiredObjectKeys(
			ids.tenant,
			"2026-12-28T00:00:00.000Z",
		);
		expect(expired).toEqual([
			{
				consultationId: "c-old",
				objectKeys: ["tenants/x/audio/1.wav", "tenants/x/screen/1.jpg"],
			},
		]);
		expect(expired.map((item) => item.consultationId)).not.toContain("c-live");
	});

	it("removes the consultation's content and answers that cite it, keeps the question and the purged row", async () => {
		seedExpiredConsultation("2026-01-01T00:00:00.000Z");
		await repository.consultations.purgeByIds(
			ids.tenant,
			["c-old"],
			"2026-12-28T00:00:00.000Z",
		);
		const count = (sql: string) =>
			(harness.sqlite.prepare(sql).get() as { n: number }).n;
		expect(count("SELECT COUNT(*) AS n FROM consultation_passages")).toBe(0);
		expect(count("SELECT COUNT(*) AS n FROM consultation_passage_masks")).toBe(
			0,
		);
		expect(count("SELECT COUNT(*) AS n FROM consultation_summaries")).toBe(0);
		expect(
			count("SELECT COUNT(*) AS n FROM consultation_recording_chunks"),
		).toBe(0);
		expect(count("SELECT COUNT(*) AS n FROM question_answers")).toBe(0);
		expect(
			count("SELECT COUNT(*) AS n FROM question_answer_consultation_passages"),
		).toBe(0);
		expect(count("SELECT COUNT(*) AS n FROM questions")).toBe(1);
		expect(
			count(
				"SELECT COUNT(*) AS n FROM ai_usage_records WHERE consultation_id IS NULL",
			),
		).toBe(1);
		expect(
			count(
				"SELECT COUNT(*) AS n FROM consultations WHERE id = 'c-old' AND purged_at = '2026-12-28T00:00:00.000Z'",
			),
		).toBe(1);
		expect(
			await repository.consultations.findById(ids.tenant, "c-old"),
		).toMatchObject({ purgedAt: "2026-12-28T00:00:00.000Z" });
	});
});

describe("D1ConsultationRepository consents", () => {
	it("inserts only the first consent decision for a participant", async () => {
		repository = new D1ConsultationRepository(createD1CompatibleDatabase());
		const response = await harness.request("/consultations", {
			method: "POST",
			token: sessionTokens.aoki,
			body: {
				title: "同意の記録",
				assigneeUserId: ids.aoki,
				organizationId: ids.headDesk,
				referenceDocumentIds: [ids.document],
				participants: [{ displayName: "顧客 担当A" }],
			},
		});
		const consultation = (await response.json()) as {
			participants: { id: string }[];
		};
		const participantId = consultation.participants[0].id;
		const consent = {
			participantId,
			decision: "granted" as const,
			privacyNoticeVersionId: ids.notice,
			decidedByUserId: ids.aoki,
			decidedAt: "2026-12-28T00:00:00.000Z",
		};

		expect(await repository.consents.insertIfAbsent(consent)).toBe(true);
		expect(
			await repository.consents.insertIfAbsent({
				...consent,
				decision: "declined",
			}),
		).toBe(false);
		expect(await repository.consents.insertIfAbsent(consent)).toBe(false);

		expect(
			harness.sqlite
				.prepare(
					"SELECT decision FROM consultation_consents WHERE participant_id = ?",
				)
				.get(participantId),
		).toEqual({ decision: "granted" });
	});
});

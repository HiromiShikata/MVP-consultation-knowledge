import { describe, expect, it } from "vitest";
import type {
	EvidenceCandidate,
	ConsultationPassageSource,
} from "./questionPorts";
import { questionAsk } from "./questionAsk";
import type { TenantMonthlyUsage } from "../entity/TenantMonthlyUsage";
import type { TenantMonthlyUsageGate } from "./tenantMonthlyUsageLimit";
import {
	ASKER_ID,
	callerOf,
	inMemoryQuestionPorts,
	stubConsultationAi,
	TENANT_ID,
} from "./questionTestDoubles";

const QUESTION_ID = "question-1";
const TEXT = "取込順はどう決めますか";

const seatCandidate = (
	passageId: string,
	vector: number[],
	overrides: Partial<EvidenceCandidate> = {},
): EvidenceCandidate =>
	({
		kind: "consultationPassage",
		passageId,
		consultationId: "consultation-1",
		consultationTitle: "開始時期・勤怠データ移行・価格相談",
		organizationId: "org-honsha",
		assigneeUserId: "user-aoki",
		parentId: "consultation-1",
		recordedAt: "2026-06-01T00:00:00.000Z",
		text: `${passageId} の本文`,
		vector,
		...overrides,
	}) as EvidenceCandidate;

const sourceOf = (passageId: string): ConsultationPassageSource => ({
	passageId,
	consultationId: "consultation-1",
	consultationTitle: "開始時期・勤怠データ移行・価格相談",
	organizationId: "org-honsha",
	assigneeUserId: "user-aoki",
	startMs: 18_000,
	speakerName: "青木",
	quote: `${passageId} の本文`,
	screenCapture: null,
});

const askInput = { questionId: QUESTION_ID, text: TEXT };

describe("questionAsk", () => {
	it("returns the stored result without calling AI when the same question is sent again", async () => {
		const { ai, calls } = stubConsultationAi();
		const { ports, state } = inMemoryQuestionPorts({ ai });
		await questionAsk(ports, callerOf(), askInput);
		const callsBefore = { ...calls };
		const result = await questionAsk(ports, callerOf(), askInput);
		expect(result.status).toBe("existing");
		expect(calls).toEqual(callsBefore);
		expect(state.questions.size).toBe(1);
	});

	it("does not reveal another user's question", async () => {
		const { ai } = stubConsultationAi();
		const { ports } = inMemoryQuestionPorts({ ai });
		await questionAsk(ports, callerOf(), askInput);
		const result = await questionAsk(
			ports,
			callerOf({ userId: "user-nishimura" }),
			askInput,
		);
		expect(result).toEqual({ status: "notFound" });
	});

	it("rejects the same ID with a different text", async () => {
		const { ai } = stubConsultationAi();
		const { ports, state } = inMemoryQuestionPorts({ ai });
		await questionAsk(ports, callerOf(), askInput);
		const result = await questionAsk(ports, callerOf(), {
			...askInput,
			text: "別の質問",
		});
		expect(result).toEqual({ status: "conflict" });
		expect(state.questions.get(QUESTION_ID)?.text).toBe(TEXT);
	});

	const aiFailureCases: {
		name: string;
		behavior: Parameters<typeof stubConsultationAi>[0];
	}[] = [
		{
			name: "embedding failure saves nothing",
			behavior: {
				embed: async () => ({ status: "failed", reason: "unavailable" }),
			},
		},
		{
			name: "embedding without a vector saves nothing",
			behavior: {
				embed: async () => ({ status: "ok", modelId: "m", vectors: [] }),
			},
		},
	];
	it.each(aiFailureCases)("$name", async ({ behavior }) => {
		const { ai } = stubConsultationAi(behavior);
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push(seatCandidate("cp-1", [1, 0]));
		const result = await questionAsk(ports, callerOf(), askInput);
		expect(result).toEqual({ status: "aiUnavailable" });
		expect(state.questions.size).toBe(0);
		expect(state.usage).toEqual([]);
	});

	it("saves noEvidence without calling answer when no visible evidence reaches the threshold", async () => {
		const { ai, calls } = stubConsultationAi({
			embed: async () => ({ status: "ok", modelId: "m", vectors: [[1, 0]] }),
		});
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push(seatCandidate("cp-1", [0, 1]));
		const result = await questionAsk(ports, callerOf(), askInput);
		expect(result.status).toBe("created");
		if (result.status !== "created") return;
		expect(result.detail.status).toBe("noEvidence");
		expect(result.detail.answer).toBeNull();
		expect(calls.answer).toBe(0);
		expect(state.usage.map((row) => row.operation)).toEqual(["embedding"]);
	});

	it("does not use evidence the asker cannot see", async () => {
		const { ai, calls } = stubConsultationAi();
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push(
			seatCandidate("cp-hidden", [1, 0], {
				assigneeUserId: "user-other",
				organizationId: "org-nishi",
			}),
		);
		const result = await questionAsk(
			ports,
			callerOf({
				askScope: { kind: "organizations", organizationIds: ["org-honsha"] },
			}),
			askInput,
		);
		expect(result.status === "created" && result.detail.status).toBe(
			"noEvidence",
		);
		expect(calls.answer).toBe(0);
	});

	it("uses a reference document shared by an ancestor of the asker's own organization when the asker sees only own consultations", async () => {
		const root = {
			id: "org-honsha",
			tenantId: TENANT_ID,
			name: "本社",
			parentId: null,
		};
		const care = {
			id: "org-honsha-care",
			tenantId: TENANT_ID,
			name: "本社 相談部",
			parentId: root.id,
		};
		const { ai } = stubConsultationAi({
			mode: "fixture",
			embed: async () => ({
				status: "ok",
				modelId: "embedding-model",
				vectors: [[1, 0]],
			}),
			answer: async (input) => ({
				status: "ok",
				answerable: true,
				answerText: "三日前の正午です。",
				citedEvidenceIds: input.evidence.map((item) => item.id),
			}),
		});
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push({
			kind: "referenceDocumentPassage",
			passageId: "rd-shared",
			referenceDocumentId: "document-1",
			name: "勤怠クラウド料金案内",
			organizationId: root.id,
			sharedToChildOrganizations: true,
			parentId: "document-1",
			recordedAt: "2026-06-01T00:00:00.000Z",
			text: "料金ページの現行プランを確認してから案内します。",
			vector: [1, 0],
		});
		const result = await questionAsk(
			ports,
			callerOf({
				askScope: { kind: "organizations", organizationIds: [] },
				documentScope: { kind: "organizations", organizationIds: [care.id] },
				organizations: [root, care],
			}),
			askInput,
		);
		expect(result.status === "created" && result.detail.status).toBe(
			"answered",
		);
	});

	it("saves the answer with ranked citations and both usage records", async () => {
		const { ai } = stubConsultationAi({
			mode: "fixture",
			embed: async () => ({
				status: "ok",
				modelId: "embedding-model",
				vectors: [[1, 0]],
			}),
			answer: async (input) => {
				expect(input.evidence.map((item) => item.id)).toEqual([
					"cp-high",
					"cp-low",
				]);
				return {
					status: "ok",
					answerable: true,
					answerText: "相談の席は保護者の隣です。",
					citedEvidenceIds: ["cp-high", "cp-low"],
				};
			},
		});
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push(
			seatCandidate("cp-low", [0.6, 0.8]),
			seatCandidate("cp-high", [1, 0]),
		);
		state.consultationSources.set("cp-high", sourceOf("cp-high"));
		state.consultationSources.set("cp-low", sourceOf("cp-low"));
		const result = await questionAsk(ports, callerOf(), askInput);
		expect(result.status).toBe("created");
		if (result.status !== "created") return;
		expect(result.detail.status).toBe("answered");
		expect(result.detail.answer).toEqual({
			text: "相談の席は保護者の隣です。",
		});
		expect(
			result.detail.citations.map(
				(citation) =>
					citation.kind === "consultationPassage" && citation.passageId,
			),
		).toEqual(["cp-high", "cp-low"]);
		const stored = state.answers.get(QUESTION_ID);
		expect(
			stored?.citations.map((citation) => [citation.passageId, citation.rank]),
		).toEqual([
			["cp-high", 1],
			["cp-low", 2],
		]);
		expect(state.usage.map((row) => [row.operation, row.modelId])).toEqual([
			["embedding", "fixture:embedding-model"],
			["answer", "fixture:answer-model"],
		]);
		expect(state.questions.get(QUESTION_ID)?.askedByUserId).toBe(ASKER_ID);
		expect(state.questions.get(QUESTION_ID)?.tenantId).toBe(TENANT_ID);
	});

	it("does not record the fixture prefix for the workersAi mode", async () => {
		const { ai } = stubConsultationAi({
			mode: "workersAi",
			answer: async () => ({
				status: "ok",
				answerable: true,
				answerText: "はい",
				citedEvidenceIds: ["cp-1"],
			}),
		});
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push(seatCandidate("cp-1", [1, 0]));
		state.consultationSources.set("cp-1", sourceOf("cp-1"));
		await questionAsk(ports, callerOf(), askInput);
		expect(state.usage.map((row) => row.modelId)).toEqual([
			"embedding-model",
			"answer-model",
		]);
	});

	const noEvidenceAnswers: {
		name: string;
		answer: {
			status: "ok";
			answerable: boolean;
			answerText: string | null;
			citedEvidenceIds: string[];
		};
	}[] = [
		{
			name: "answerable is false",
			answer: {
				status: "ok",
				answerable: false,
				answerText: "x",
				citedEvidenceIds: ["cp-1"],
			},
		},
		{
			name: "answer text is missing",
			answer: {
				status: "ok",
				answerable: true,
				answerText: null,
				citedEvidenceIds: ["cp-1"],
			},
		},
		{
			name: "no citation is given",
			answer: {
				status: "ok",
				answerable: true,
				answerText: "x",
				citedEvidenceIds: [],
			},
		},
		{
			name: "a citation is not a candidate",
			answer: {
				status: "ok",
				answerable: true,
				answerText: "x",
				citedEvidenceIds: ["cp-1", "cp-unknown"],
			},
		},
	];
	it.each(noEvidenceAnswers)(
		"stores noEvidence when $name",
		async ({ answer }) => {
			const { ai, calls } = stubConsultationAi({
				embed: async () => ({ status: "ok", modelId: "m", vectors: [[1, 0]] }),
				answer: async () => answer,
			});
			const { ports, state } = inMemoryQuestionPorts({ ai });
			state.candidates.push(seatCandidate("cp-1", [1, 0]));
			const result = await questionAsk(ports, callerOf(), askInput);
			expect(result.status === "created" && result.detail.status).toBe(
				"noEvidence",
			);
			expect(calls.answer).toBe(1);
			expect(state.answers.get(QUESTION_ID)?.citations).toEqual([]);
			expect(state.answers.get(QUESTION_ID)?.answer.answerText).toBeNull();
		},
	);

	it("saves nothing when the answer call fails", async () => {
		const { ai } = stubConsultationAi({
			embed: async () => ({ status: "ok", modelId: "m", vectors: [[1, 0]] }),
			answer: async () => ({ status: "failed", reason: "unavailable" }),
		});
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push(seatCandidate("cp-1", [1, 0]));
		expect(await questionAsk(ports, callerOf(), askInput)).toEqual({
			status: "aiUnavailable",
		});
		expect(state.questions.size).toBe(0);
		expect(state.answers.size).toBe(0);
		expect(state.usage).toEqual([]);
	});

	it("refunds the question count it added once when saving the question fails", async () => {
		const { ai } = stubConsultationAi();
		const { ports } = inMemoryQuestionPorts({ ai });
		let countedQuestions = 0;
		const tenantUsage: TenantMonthlyUsageGate = {
			monthlyUsages: {
				findByTenantAndMonth: async () => null,
				addWithinLimit: async (increment) => {
					countedQuestions += increment.questionCountDelta;
					return { outcome: "added", usage: {} as TenantMonthlyUsage };
				},
				subtractWithFloor: async (subtraction) => {
					countedQuestions = Math.max(
						0,
						countedQuestions - subtraction.questionCountDelta,
					);
				},
				addRecordingSecondsOnce: async () => {},
			},
			hasContract: async () => true,
			limit: { recordingSeconds: 1_000, questionCount: 10 },
		};
		ports.tenantUsage = tenantUsage;
		ports.questions.insertWithAnswer = async () => {
			throw new Error("save failed");
		};
		await expect(questionAsk(ports, callerOf(), askInput)).rejects.toThrow(
			"save failed",
		);
		expect(countedQuestions).toBe(0);
	});
});

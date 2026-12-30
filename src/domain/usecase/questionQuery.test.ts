import { describe, expect, it } from "vitest";
import type {
	Question,
	AnswerCitation,
	QuestionAnswer,
} from "../consultation/types";
import { questionGet, questionList } from "./questionQuery";
import type {
	ConsultationPassageSource,
	QuestionPorts,
	ReferencePassageSource,
} from "./questionPorts";
import {
	ASKER_ID,
	callerOf,
	inMemoryQuestionPorts,
	stubConsultationAi,
	TENANT_ID,
	emptyQuestionState,
	type InMemoryQuestionState,
} from "./questionTestDoubles";

const NOW = "2026-12-29T01:00:00.000Z";

const question = (
	id: string,
	askedByUserId = ASKER_ID,
	text = `質問 ${id}`,
): Question => ({
	id,
	tenantId: TENANT_ID,
	askedByUserId,
	text,
	askedAt: NOW,
});

const answered = (questionId: string, answerText: string): QuestionAnswer => ({
	questionId,
	status: "answered",
	answerText,
	modelId: "answer-model",
	answeredAt: NOW,
});

const consultationSource = (
	overrides: Partial<ConsultationPassageSource> = {},
): ConsultationPassageSource => ({
	passageId: "cp-1",
	consultationId: "consultation-1",
	consultationTitle: "開始時期・勤怠データ移行・価格相談",
	organizationId: "org-honsha",
	assigneeUserId: "user-aoki",
	startMs: 18_000,
	speakerName: "青木",
	quote: "お子様は保護者の隣が安心です",
	screenCapture: { recordingId: "rec-1", sequence: 2, offsetMs: 15_000 },
	...overrides,
});

const referenceSource = (
	overrides: Partial<ReferencePassageSource> = {},
): ReferencePassageSource => ({
	passageId: "rd-1",
	referenceDocumentId: "doc-1",
	name: "勤怠クラウド料金案内",
	organizationId: "org-honsha",
	sharedToChildOrganizations: true,
	sequence: 2,
	quote: "変更期限は三日前の正午です",
	...overrides,
});

const seed = (
	state: InMemoryQuestionState,
	questionRow: Question,
	answer: QuestionAnswer | null,
	citations: AnswerCitation[] = [],
) => {
	state.questions.set(questionRow.id, questionRow);
	if (answer) state.answers.set(questionRow.id, { answer, citations });
};

const load = (state: InMemoryQuestionState) =>
	inMemoryQuestionPorts({ ai: stubConsultationAi().ai, state }).ports;

describe("questionGet", () => {
	it("returns null for another user's question and for a missing one", async () => {
		const state = emptyQuestionState();
		seed(state, question("q-1", "user-nishimura"), null);
		const ports = load(state);
		expect(await questionGet(ports, callerOf(), "q-1")).toBeNull();
		expect(await questionGet(ports, callerOf(), "q-missing")).toBeNull();
	});

	it("reports a question whose answer rows were purged as expired", async () => {
		const state = emptyQuestionState();
		seed(state, question("q-1"), null);
		const detail = await questionGet(load(state), callerOf(), "q-1");
		expect(detail).toMatchObject({
			status: "answered",
			answer: null,
			citations: [],
			citationsRemoved: false,
			expired: true,
		});
	});

	it("returns noEvidence without an answer", async () => {
		const state = emptyQuestionState();
		seed(state, question("q-1"), {
			questionId: "q-1",
			status: "noEvidence",
			answerText: null,
			modelId: null,
			answeredAt: NOW,
		});
		const detail = await questionGet(load(state), callerOf(), "q-1");
		expect(detail).toMatchObject({
			status: "noEvidence",
			answer: null,
			expired: false,
		});
	});

	it("shows the citation with its time label, speaker and screen image URL", async () => {
		const state = emptyQuestionState();
		seed(state, question("q-1"), answered("q-1", "保護者の隣です。"), [
			{ kind: "consultationPassage", passageId: "cp-1", rank: 1, score: 0.9 },
		]);
		state.consultationSources.set("cp-1", consultationSource());
		const detail = await questionGet(load(state), callerOf(), "q-1");
		expect(detail?.answer).toEqual({ text: "保護者の隣です。" });
		expect(detail?.citations).toEqual([
			{
				kind: "consultationPassage",
				consultationId: "consultation-1",
				consultationTitle: "開始時期・勤怠データ移行・価格相談",
				passageId: "cp-1",
				startMs: 18_000,
				timeLabel: "0:18",
				speakerName: "青木",
				speakerDepartment: null,
				speakerPosition: null,
				experienceYears: null,
				addresseeName: null,
				recordedAt: null,
				confirmedByName: null,
				confirmedAt: null,
				trust: { level: "low", reason: "経験年数の記録がありません。" },
				quote: "お子様は保護者の隣が安心です",
				screenCapture: {
					recordingId: "rec-1",
					sequence: 2,
					offsetMs: 15_000,
					url: "/api/consultations/consultation-1/recordings/rec-1/screen-captures/2",
				},
			},
		]);
	});

	it("omits the screen image URL for a caller who may not view screen captures", async () => {
		const state = emptyQuestionState();
		seed(state, question("q-1"), answered("q-1", "保護者の隣です。"), [
			{ kind: "consultationPassage", passageId: "cp-1", rank: 1, score: 0.9 },
		]);
		state.consultationSources.set("cp-1", consultationSource());
		const detail = await questionGet(
			load(state),
			callerOf({ canViewScreenCaptures: false }),
			"q-1",
		);
		expect(detail?.citations).toEqual([
			expect.objectContaining({ passageId: "cp-1", screenCapture: null }),
		]);
	});

	it("shows a reference passage only when the asker's scope covers its organization or its shared parent", async () => {
		const cases: {
			name: string;
			source: ReferencePassageSource;
			scopeOrganizationIds: string[];
			visible: boolean;
		}[] = [
			{
				name: "own organization",
				source: referenceSource(),
				scopeOrganizationIds: ["org-honsha"],
				visible: true,
			},
			{
				name: "unrelated organization",
				source: referenceSource({ organizationId: "org-nishi" }),
				scopeOrganizationIds: ["org-honsha"],
				visible: false,
			},
			{
				name: "parent shared to its children",
				source: referenceSource({
					organizationId: "org-honsha",
					sharedToChildOrganizations: true,
				}),
				scopeOrganizationIds: ["org-nishi-desk"],
				visible: true,
			},
			{
				name: "parent not shared to its children",
				source: referenceSource({
					organizationId: "org-honsha",
					sharedToChildOrganizations: false,
				}),
				scopeOrganizationIds: ["org-nishi-desk"],
				visible: false,
			},
		];
		for (const testCase of cases) {
			const state = emptyQuestionState();
			seed(state, question("q-1"), answered("q-1", "期限です。"), [
				{
					kind: "referenceDocumentPassage",
					passageId: "rd-1",
					rank: 1,
					score: 0.8,
				},
			]);
			state.referenceSources.set("rd-1", testCase.source);
			const caller = callerOf({
				askScope: {
					kind: "organizations",
					organizationIds: testCase.scopeOrganizationIds,
				},
				organizations: [
					{
						id: "org-honsha",
						tenantId: TENANT_ID,
						name: "本社",
						parentId: null,
					},
					{
						id: "org-nishi-desk",
						tenantId: TENANT_ID,
						name: "西支店 相談部",
						parentId: "org-honsha",
					},
				],
			});
			const detail = await questionGet(load(state), caller, "q-1");
			expect(detail?.citations.length === 1, testCase.name).toBe(
				testCase.visible,
			);
			expect(detail?.citationsRemoved, testCase.name).toBe(!testCase.visible);
		}
	});

	it("drops invisible and purged citations and withholds the answer text when any is removed", async () => {
		const state = emptyQuestionState();
		seed(state, question("q-1"), answered("q-1", "期限です。"), [
			{
				kind: "consultationPassage",
				passageId: "cp-hidden",
				rank: 1,
				score: 0.9,
			},
			{
				kind: "consultationPassage",
				passageId: "cp-visible",
				rank: 2,
				score: 0.8,
			},
			{
				kind: "consultationPassage",
				passageId: "cp-purged",
				rank: 3,
				score: 0.7,
			},
		]);
		state.consultationSources.set(
			"cp-hidden",
			consultationSource({
				passageId: "cp-hidden",
				assigneeUserId: "user-other",
				organizationId: "org-nishi",
			}),
		);
		state.consultationSources.set(
			"cp-visible",
			consultationSource({ passageId: "cp-visible" }),
		);
		const detail = await questionGet(
			load(state),
			callerOf({
				askScope: { kind: "organizations", organizationIds: ["org-honsha"] },
			}),
			"q-1",
		);
		expect(
			detail?.citations.map(
				(citation) =>
					citation.kind === "consultationPassage" && citation.passageId,
			),
		).toEqual(["cp-visible"]);
		expect(detail?.citationsRemoved).toBe(true);
		expect(detail?.answer).toBeNull();
	});

	it("removes the answer text when every citation is no longer visible", async () => {
		const state = emptyQuestionState();
		seed(state, question("q-1"), answered("q-1", "期限です。"), [
			{
				kind: "consultationPassage",
				passageId: "cp-hidden",
				rank: 1,
				score: 0.9,
			},
		]);
		state.consultationSources.set(
			"cp-hidden",
			consultationSource({
				passageId: "cp-hidden",
				assigneeUserId: "user-other",
				organizationId: "org-nishi",
			}),
		);
		const detail = await questionGet(
			load(state),
			callerOf({
				askScope: { kind: "organizations", organizationIds: ["org-honsha"] },
			}),
			"q-1",
		);
		expect(detail).toMatchObject({
			status: "answered",
			answer: null,
			citations: [],
			citationsRemoved: true,
			expired: false,
		});
	});
});

describe("questionList", () => {
	it("lists only the asker's questions with previews, paged", async () => {
		const state = emptyQuestionState();
		seed(
			state,
			question("q-1", ASKER_ID, "取込順"),
			answered("q-1", "保護者の隣です。"),
		);
		seed(state, question("q-2", ASKER_ID, "期限"), null);
		seed(state, question("q-3", ASKER_ID, "利用料"), {
			questionId: "q-3",
			status: "noEvidence",
			answerText: null,
			modelId: null,
			answeredAt: NOW,
		});
		seed(
			state,
			question("q-4", "user-nishimura", "他人の質問"),
			answered("q-4", "非表示"),
		);
		const result = await questionList(load(state), callerOf(), {
			limit: 2,
			offset: 0,
		});
		expect(result.total).toBe(3);
		expect(result.items).toEqual([
			{
				id: "q-1",
				text: "取込順",
				askedAt: NOW,
				status: "answered",
				answerPreview: "保護者の隣です。",
			},
			{
				id: "q-2",
				text: "期限",
				askedAt: NOW,
				status: "answered",
				answerPreview: null,
			},
		]);
		const nextPage = await questionList(load(state), callerOf(), {
			limit: 2,
			offset: 2,
		});
		expect(nextPage.items.map((item) => item.id)).toEqual(["q-3"]);
		expect(nextPage.items[0]?.status).toBe("noEvidence");
	});

	it("withholds the answer preview when a citation is no longer visible, and keeps the question text", async () => {
		const state = emptyQuestionState();
		seed(
			state,
			question("q-1", ASKER_ID, "取込順"),
			answered("q-1", "保護者の隣です。"),
			[
				{
					kind: "consultationPassage",
					passageId: "cp-hidden",
					rank: 1,
					score: 0.9,
				},
			],
		);
		state.consultationSources.set(
			"cp-hidden",
			consultationSource({
				passageId: "cp-hidden",
				assigneeUserId: "user-other",
				organizationId: "org-nishi",
			}),
		);
		const result = await questionList(
			load(state),
			callerOf({
				askScope: { kind: "organizations", organizationIds: ["org-honsha"] },
			}),
			{
				limit: 10,
				offset: 0,
			},
		);
		expect(result.items).toEqual([
			{
				id: "q-1",
				text: "取込順",
				askedAt: NOW,
				status: "answered",
				answerPreview: null,
			},
		]);
	});
});

const countPortCalls = (ports: QuestionPorts) => {
	const calls: string[] = [];
	const counted = <T extends object>(scope: string, target: T): T =>
		Object.fromEntries(
			Object.entries(target).map(([name, value]) => [
				name,
				typeof value === "function"
					? (...args: unknown[]) => {
							calls.push(`${scope}.${name}`);
							return (value as (...rest: unknown[]) => unknown)(...args);
						}
					: value,
			]),
		) as T;
	return {
		ports: {
			...ports,
			questions: counted("questions", ports.questions),
			evidence: counted("evidence", ports.evidence),
		},
		calls,
	};
};

describe("questionList port calls", () => {
	it("looks up a page's answers and citations in one batch call each, not one per row", async () => {
		const state = emptyQuestionState();
		for (const id of ["q-1", "q-2", "q-3", "q-4", "q-5"]) {
			seed(
				state,
				question(id, ASKER_ID, `質問 ${id}`),
				answered(id, `回答 ${id}`),
				[
					{
						kind: "consultationPassage",
						passageId: "cp-1",
						rank: 1,
						score: 0.9,
					},
					{
						kind: "referenceDocumentPassage",
						passageId: "rd-1",
						rank: 2,
						score: 0.8,
					},
				],
			);
		}
		state.consultationSources.set("cp-1", consultationSource());
		state.referenceSources.set("rd-1", referenceSource());
		const counted = countPortCalls(load(state));
		const result = await questionList(counted.ports, callerOf(), {
			limit: 10,
			offset: 0,
		});
		expect(result.items.map((item) => item.answerPreview)).toEqual([
			"回答 q-1",
			"回答 q-2",
			"回答 q-3",
			"回答 q-4",
			"回答 q-5",
		]);
		expect(counted.calls).toEqual([
			"questions.listByAsker",
			"questions.findAnswers",
			"evidence.findCitationSources",
		]);
	});
});

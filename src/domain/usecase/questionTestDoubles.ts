import type {
	AnswerCitation,
	Question,
	QuestionAnswer,
} from "../consultation/types";
import type { OrganizationViewScope } from "../consultation/consultationVisibility";
import type { ConsultationAi } from "./consultationPorts";
import type {
	ConsultationPassageSource,
	EvidenceCandidate,
	QuestionAiUsageRecord,
	QuestionCaller,
	QuestionListRow,
	QuestionPorts,
	ReferencePassageSource,
	StoredQuestionAnswer,
} from "./questionPorts";

export const TENANT_ID = "tenant-sample-kintai";
export const ASKER_ID = "user-aoki";
export const NOW_ISO = "2026-12-29T01:00:00.000Z";

export const allScope: OrganizationViewScope = { kind: "all" };

export function callerOf(
	overrides: Partial<QuestionCaller> = {},
): QuestionCaller {
	return {
		tenantId: TENANT_ID,
		userId: ASKER_ID,
		askScope: allScope,
		canViewScreenCaptures: true,
		organizations: [],
		...overrides,
	};
}

export type StubAiBehavior = {
	mode?: "fixture" | "workersAi";
	embed?: ConsultationAi["embed"];
	answer?: ConsultationAi["answer"];
};

export function stubConsultationAi(behavior: StubAiBehavior = {}): {
	ai: ConsultationAi;
	calls: { embed: number; answer: number };
} {
	const calls = { embed: 0, answer: 0 };
	const notUsed = () => {
		throw new Error("not used by question usecases");
	};
	const ai: ConsultationAi = {
		mode: behavior.mode ?? "fixture",
		modelIds: {
			transcription: "transcription-model",
			masking: "masking-model",
			summary: "summary-model",
			embedding: "embedding-model",
			answer: "answer-model",
		},
		transcribe: notUsed,
		proposeMasks: notUsed,
		summarize: notUsed,
		embed: async (input) => {
			calls.embed += 1;
			return behavior.embed
				? behavior.embed(input)
				: { status: "ok", modelId: "embedding-model", vectors: [[1, 0]] };
		},
		answer: async (input) => {
			calls.answer += 1;
			return behavior.answer
				? behavior.answer(input)
				: {
						status: "ok",
						answerable: false,
						answerText: null,
						citedEvidenceIds: [],
					};
		},
	};
	return { ai, calls };
}

export type InMemoryQuestionState = {
	questions: Map<string, Question>;
	answers: Map<string, StoredQuestionAnswer>;
	usage: QuestionAiUsageRecord[];
	candidates: EvidenceCandidate[];
	consultationSources: Map<string, ConsultationPassageSource>;
	referenceSources: Map<string, ReferencePassageSource>;
};

export function emptyQuestionState(): InMemoryQuestionState {
	return {
		questions: new Map(),
		answers: new Map(),
		usage: [],
		candidates: [],
		consultationSources: new Map(),
		referenceSources: new Map(),
	};
}

export function inMemoryQuestionPorts(input: {
	ai: ConsultationAi;
	state?: InMemoryQuestionState;
	nowIso?: string;
}): { ports: QuestionPorts; state: InMemoryQuestionState } {
	const state = input.state ?? emptyQuestionState();
	let sequence = 0;
	const ports: QuestionPorts = {
		ai: input.ai,
		clock: { nowIso: () => input.nowIso ?? NOW_ISO },
		newId: () => {
			sequence += 1;
			return `generated-${sequence}`;
		},
		questions: {
			findById: async (tenantId, id) => {
				const question = state.questions.get(id);
				return question && question.tenantId === tenantId ? question : null;
			},
			listByAsker: async (tenantId, askedByUserId, limit, offset) => {
				const rows: QuestionListRow[] = [...state.questions.values()]
					.filter(
						(question) =>
							question.tenantId === tenantId &&
							question.askedByUserId === askedByUserId,
					)
					.sort((left, right) =>
						right.askedAt !== left.askedAt
							? right.askedAt.localeCompare(left.askedAt)
							: left.id.localeCompare(right.id),
					)
					.map((question) => {
						const stored = state.answers.get(question.id);
						return {
							question,
							answerStatus: stored ? stored.answer.status : null,
							answerText: stored ? stored.answer.answerText : null,
						};
					});
				return {
					items: rows.slice(offset, offset + limit),
					total: rows.length,
				};
			},
			findAnswer: async (questionId) => state.answers.get(questionId) ?? null,
			findAnswers: async (questionIds) =>
				new Map(
					questionIds.flatMap((id) => {
						const stored = state.answers.get(id);
						return stored ? [[id, stored] as const] : [];
					}),
				),
			insertWithAnswer: async (question, answer, citations, usage) => {
				state.questions.set(question.id, question);
				state.answers.set(question.id, {
					answer: answer as QuestionAnswer,
					citations: citations as AnswerCitation[],
				});
				state.usage.push(...usage);
			},
		},
		evidence: {
			listCandidates: async () => [...state.candidates],
			searchCandidates: async () => [...state.candidates],
			findConsultationPassage: async (_tenantId, passageId) =>
				state.consultationSources.get(passageId) ?? null,
			findReferencePassage: async (_tenantId, passageId) =>
				state.referenceSources.get(passageId) ?? null,
			findCitationSources: async (_tenantId, citations) => {
				const consultationPassages = new Map();
				const referencePassages = new Map();
				for (const citation of citations) {
					if (citation.kind === "consultationPassage") {
						const source = state.consultationSources.get(citation.passageId);
						if (source) consultationPassages.set(citation.passageId, source);
					} else {
						const source = state.referenceSources.get(citation.passageId);
						if (source) referencePassages.set(citation.passageId, source);
					}
				}
				return { consultationPassages, referencePassages };
			},
		},
	};
	return { ports, state };
}

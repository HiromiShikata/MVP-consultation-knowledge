import type { Question } from "../consultation/types";
import { answerPreviewOf } from "../question/questionRules";
import {
	loadQuestionDetail,
	type QuestionDetailView,
	type QuestionSummaryView,
	visibleCitationsFromSources,
} from "./questionDetail";
import type {
	CitationSources,
	QuestionCaller,
	QuestionPorts,
	StoredQuestionAnswer,
} from "./questionPorts";

export async function questionGet(
	ports: QuestionPorts,
	caller: QuestionCaller,
	questionId: string,
): Promise<QuestionDetailView | null> {
	const question = await ports.questions.findById(caller.tenantId, questionId);
	if (question === null || question.askedByUserId !== caller.userId)
		return null;
	return loadQuestionDetail(ports, caller, question);
}

export async function questionList(
	ports: QuestionPorts,
	caller: QuestionCaller,
	input: { limit: number; offset: number },
): Promise<{ items: QuestionSummaryView[]; total: number }> {
	const result = await ports.questions.listByAsker(
		caller.tenantId,
		caller.userId,
		input.limit,
		input.offset,
	);
	const answers = await ports.questions.findAnswers(
		result.items
			.filter((row) => row.answerText !== null)
			.map((row) => row.question.id),
	);
	const citations = [...answers.values()].flatMap((stored) =>
		stored.citations.map((citation) => ({
			kind: citation.kind,
			passageId: citation.passageId,
		})),
	);
	const sources = await ports.evidence.findCitationSources(
		caller.tenantId,
		citations,
	);
	return {
		total: result.total,
		items: result.items.map((row) => ({
			id: row.question.id,
			text: row.question.text,
			askedAt: row.question.askedAt,
			status: row.answerStatus ?? "answered",
			answerPreview: answerPreviewFor(answers, sources, caller, row),
		})),
	};
}

/** The preview is withheld when any saved citation is no longer visible. */
function answerPreviewFor(
	answers: ReadonlyMap<string, StoredQuestionAnswer>,
	sources: CitationSources,
	caller: QuestionCaller,
	row: { question: Question; answerText: string | null },
): string | null {
	if (row.answerText === null) return null;
	const stored = answers.get(row.question.id);
	if (stored === undefined) return null;
	const { citationsRemoved } = visibleCitationsFromSources(
		caller,
		stored.citations,
		sources,
	);
	return citationsRemoved ? null : answerPreviewOf(row.answerText);
}

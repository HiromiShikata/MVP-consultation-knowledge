export type QuestionAnswerStatus = "answered" | "noEvidence";

export type QuestionSummary = {
	id: string;
	text: string;
	askedAt: string;
	status: QuestionAnswerStatus;
	answerPreview: string | null;
};

export type QuestionSummaryPage = {
	items: QuestionSummary[];
	total: number;
	limit: number;
	offset: number;
};

export type PendingQuestion = { id: string; text: string };

export function questionIdForSubmission(
	pending: PendingQuestion | null,
	text: string,
	newId: () => string,
): PendingQuestion {
	if (pending !== null && pending.text === text) return pending;
	return { id: newId(), text };
}

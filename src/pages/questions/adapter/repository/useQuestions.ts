import { useCallback, useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";
import type { QuestionSummaryPage } from "../../domain/questionSummary";

export const QUESTION_LIST_LIMIT = 20;

export function useQuestionList() {
	const [page, setPage] = useState<QuestionSummaryPage | null>(null);
	const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null);
	const reload = useCallback(() => {
		apiRequest<QuestionSummaryPage>(
			`/questions?limit=${QUESTION_LIST_LIMIT}&offset=0`,
		)
			.then((result) => {
				setPage(result);
				setLoadErrorStatus(null);
			})
			.catch((failure: unknown) =>
				setLoadErrorStatus(failure instanceof ApiError ? failure.status : 0),
			);
	}, []);
	useEffect(reload, [reload]);
	return {
		items: page?.items ?? null,
		total: page?.total ?? null,
		loadErrorStatus,
		reload,
	};
}

export const askQuestion = (questionId: string, text: string) =>
	apiRequest<{ id: string }>(`/questions/${encodeURIComponent(questionId)}`, {
		method: "PUT",
		body: JSON.stringify({ text }),
	});

import { useCallback, useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";
import type { QuestionDetail } from "../../domain/questionDetail";

export function useQuestionDetail(questionId: string) {
	const [detail, setDetail] = useState<QuestionDetail | null>(null);
	const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null);
	const reload = useCallback(() => {
		apiRequest<QuestionDetail>(`/questions/${encodeURIComponent(questionId)}`)
			.then((result) => {
				setDetail(result);
				setLoadErrorStatus(null);
			})
			.catch((failure: unknown) =>
				setLoadErrorStatus(failure instanceof ApiError ? failure.status : 0),
			);
	}, [questionId]);
	useEffect(() => {
		setDetail(null);
		reload();
	}, [reload]);
	return { detail, loadErrorStatus, reload };
}

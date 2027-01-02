import { apiFailureMessage } from "../../../../adapter/presentation/apiFailureMessage";
import { ApiError } from "../../../../adapter/repository/http/apiRequest";

export const recordingFailureMessage = (error: unknown): string => {
	if (error instanceof ApiError && error.code === "monthlyUsageLimitReached")
		return apiFailureMessage(error);
	return error instanceof ApiError
		? `送信できませんでした（${error.code ?? error.status}）`
		: error instanceof Error
			? error.message
			: "処理できませんでした";
};

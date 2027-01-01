import type { ApiError } from "../../../adapter/repository/http/apiRequest";
import { rateLimitedMessageOf } from "../../rateLimitMessage";

export function loginFailureMessage(failure: ApiError | null): string {
	if (failure?.status === 429) return rateLimitedMessageOf(failure.body);
	if (failure?.code === "tenantStopped")
		return "このテナントは停止中のため、ログインできません";
	if (failure?.code === "invalidCredentials")
		return "メールアドレスかパスワードが正しくありません";
	return "ログインに失敗しました";
}

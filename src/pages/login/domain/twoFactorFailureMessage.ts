import type { ApiError } from "../../../adapter/repository/http/apiRequest";

export function twoFactorFailureMessage(failure: ApiError | null): string {
	if (failure?.code === "twoFactorLocked")
		return "続けて間違えたため、しばらく待ってからやり直してください";
	if (failure?.code === "twoFactorExpired")
		return "期限が切れました。ログインからやり直してください";
	return "認証コードが正しくないか、期限が切れています";
}

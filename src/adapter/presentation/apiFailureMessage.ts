import { ApiError } from "../repository/http/apiRequest";

const messageByCode: Record<string, string> = {
	invalidCredentials: "ログインし直してください",
	forbidden: "この操作の権限がありません",
	notFound: "対象が見つかりません",
	tenantStopped: "このテナントは停止中です",
	checkoutInProgress:
		"お支払いの手続きを準備中です。しばらくしてから、もう一度お試しください",
	invalidInvitation: "この招待は無効か、期限が切れています",
	aiDailyLimit:
		"AI の 1 日の利用上限に達しました。明日あらためてお試しください",
};

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

const limitKindLabel: Record<string, string> = {
	recordingSeconds: "録音時間",
	questionCount: "質問の回数",
};

const monthlyUsageLimitMessageOf = (body: unknown): string | null => {
	if (typeof body !== "object" || body === null || !("error" in body))
		return null;
	const error = body.error;
	if (typeof error !== "object" || error === null) return null;
	const limitKind = "limitKind" in error ? error.limitKind : null;
	const resetAtIso = "resetAtIso" in error ? error.resetAtIso : null;
	if (
		typeof limitKind !== "string" ||
		!(limitKind in limitKindLabel) ||
		typeof resetAtIso !== "string" ||
		Number.isNaN(Date.parse(resetAtIso))
	)
		return null;
	const jst = new Date(Date.parse(resetAtIso) + JST_OFFSET_MS);
	return `今月の${limitKindLabel[limitKind]}の上限に達しました。${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日 9時（日本時間）に戻ります`;
};

export const apiFailureMessage = (failure: unknown) => {
	if (!(failure instanceof ApiError)) return "通信できませんでした";
	if (failure.code === "monthlyUsageLimitReached") {
		const message = monthlyUsageLimitMessageOf(failure.body);
		if (message) return message;
	}
	const known = failure.code === null ? null : messageByCode[failure.code];
	if (known) return known;
	if (failure.status === 401) return messageByCode.invalidCredentials;
	if (failure.status === 403) return messageByCode.forbidden;
	return `サーバーエラー（${failure.status}）`;
};

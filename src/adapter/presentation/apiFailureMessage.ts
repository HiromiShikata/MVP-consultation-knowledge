import { ApiError } from "../repository/http/apiRequest";

const messageByCode: Record<string, string> = {
	invalidCredentials: "ログインし直してください",
	forbidden: "この操作の権限がありません",
	notFound: "対象が見つかりません",
	tenantStopped: "このテナントは停止中です",
	invalidInvitation: "この招待は無効か、期限が切れています",
	aiDailyLimit:
		"AI の本日の利用量の上限に達しました。1 日の利用量は日本時間の毎日 9:00 にリセットされます。設定や利用状況によっては、その後も AI を利用できない場合があります",
};

export const apiFailureMessage = (failure: unknown) => {
	if (!(failure instanceof ApiError)) return "通信できませんでした";
	const known = failure.code === null ? null : messageByCode[failure.code];
	if (known) return known;
	if (failure.status === 401) return messageByCode.invalidCredentials;
	if (failure.status === 403) return messageByCode.forbidden;
	return `サーバーエラー（${failure.status}）`;
};

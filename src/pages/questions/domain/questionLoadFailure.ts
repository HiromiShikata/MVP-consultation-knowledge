export function loadFailureMessage(status: number): string {
	return status === 403
		? "この画面を見る権限がありません"
		: "質問を読み込めませんでした";
}

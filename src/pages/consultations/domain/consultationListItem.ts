export type ConsultationStatus =
	| "registered"
	| "recording"
	| "transcribing"
	| "awaitingReview"
	| "confirmed"
	| "failed";

export type ConsultationFailureCode =
	"transcriptionUnavailable" | "aiUnavailable" | "recordingTimedOut";

export type ConsultationListItem = {
	id: string;
	title: string;
	scheduledAt: string;
	assignee: { id: string; name: string };
	organization: { id: string; name: string };
	durationMs: number | null;
	status: ConsultationStatus;
	failureCode: ConsultationFailureCode | null;
};

export type ConsultationListResponse = {
	items: ConsultationListItem[];
	total: number;
	limit: number;
	offset: number;
	counts: { all: number; awaitingReview: number; confirmed: number };
};

export const CONSULTATION_STATUS_LABELS: Record<ConsultationStatus, string> = {
	registered: "登録",
	recording: "記録中",
	transcribing: "文字起こし中",
	awaitingReview: "確認待ち",
	confirmed: "確認済み",
	failed: "失敗",
};

const TOKYO_OFFSET_MS = 9 * 60 * 60 * 1000;

const pad = (value: number) => String(value).padStart(2, "0");

export function formatScheduledAt(iso: string): string {
	const local = new Date(Date.parse(iso) + TOKYO_OFFSET_MS);
	return `${local.getUTCMonth() + 1}/${local.getUTCDate()} ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

export function formatDuration(durationMs: number | null): string {
	if (durationMs === null) return "—";
	return `${Math.round(durationMs / 60000)}分`;
}

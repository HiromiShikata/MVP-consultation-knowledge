import type { ConsultationListItem } from "../../consultations/domain/consultationListItem";

export type RecentQuestion = {
	id: string;
	text: string;
	askedAt: string;
	status: "answered" | "noEvidence" | null;
};

export type HomeData = {
	canRecord: boolean;
	today?: { date: string; items: ConsultationListItem[] };
	awaitingReview?: ConsultationListItem[];
	recentQuestions?: RecentQuestion[];
};

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

export function formatHomeDate(date: string): string {
	const [year, month, day] = date.split("-").map(Number);
	const weekday =
		WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
	return `${month}月${day}日（${weekday}）`;
}

export const QUESTION_STATUS_LABELS: Record<
	NonNullable<RecentQuestion["status"]>,
	string
> & { pending: string } = {
	answered: "回答あり",
	noEvidence: "根拠なし",
	pending: "回答待ち",
};

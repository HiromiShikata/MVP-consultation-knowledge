export type ConsultationListTab = "all" | "awaitingReview" | "confirmed";

export type ConsultationListQuery = {
	tab: ConsultationListTab;
	q: string;
	offset: number;
};

export const CONSULTATION_PAGE_SIZE = 20;

const TABS: readonly ConsultationListTab[] = [
	"all",
	"awaitingReview",
	"confirmed",
];

export function parseConsultationListQuery(
	search: string,
): ConsultationListQuery {
	const params = new URLSearchParams(search);
	const tab = params.get("tab");
	const offset = Number(params.get("offset") ?? "0");
	return {
		tab: TABS.includes(tab as ConsultationListTab)
			? (tab as ConsultationListTab)
			: "all",
		q: params.get("q") ?? "",
		offset: Number.isInteger(offset) && offset >= 0 ? offset : 0,
	};
}

export function consultationListPath(
	tenantSlug: string,
	query: ConsultationListQuery,
): string {
	const params = new URLSearchParams();
	if (query.tab !== "all") params.set("tab", query.tab);
	if (query.q !== "") params.set("q", query.q);
	if (query.offset > 0) params.set("offset", String(query.offset));
	const search = params.toString();
	return `/t/${tenantSlug}/consultations${search === "" ? "" : `?${search}`}`;
}

export function previousOffset(offset: number): number | null {
	return offset === 0 ? null : Math.max(0, offset - CONSULTATION_PAGE_SIZE);
}

export function nextOffset(offset: number, total: number): number | null {
	return offset + CONSULTATION_PAGE_SIZE < total
		? offset + CONSULTATION_PAGE_SIZE
		: null;
}

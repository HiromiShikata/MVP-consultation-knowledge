export const CONSULTATION_DETAIL_TABS = [
	"transcript",
	"recording",
	"summary",
] as const;

export type ConsultationDetailTab = (typeof CONSULTATION_DETAIL_TABS)[number];

export function parseConsultationDetailTab(
	value: string | null,
): ConsultationDetailTab {
	return CONSULTATION_DETAIL_TABS.find((tab) => tab === value) ?? "transcript";
}

export function consultationDetailHref(
	consultationPath: string,
	state: { tab: ConsultationDetailTab; passageId: string | null },
): string {
	const params = new URLSearchParams({ tab: state.tab });
	if (state.passageId !== null) params.set("passage", state.passageId);
	return `${consultationPath}?${params.toString()}`;
}

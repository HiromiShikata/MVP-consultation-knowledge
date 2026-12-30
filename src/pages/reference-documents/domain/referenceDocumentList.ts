export const REFERENCE_DOCUMENT_TABS = [
	"all",
	"valid",
	"pendingUpdate",
] as const;
export type ReferenceDocumentTab = (typeof REFERENCE_DOCUMENT_TABS)[number];

export const REFERENCE_DOCUMENT_KIND_LABELS = {
	internalPolicy: "社内の規程",
	officialPage: "公式のページ",
	other: "その他",
	estimate: "見積もり",
	procedure: "手順",
	venue: "会場",
	price: "料金",
	guide: "案内",
	catalog: "カタログ",
} as const;
export type ReferenceDocumentKindCode =
	keyof typeof REFERENCE_DOCUMENT_KIND_LABELS;

export const REFERENCE_DOCUMENT_STATUS_LABELS = {
	valid: "有効",
	pendingUpdate: "更新待ち",
} as const;
export type ReferenceDocumentStatusCode =
	keyof typeof REFERENCE_DOCUMENT_STATUS_LABELS;

export const REFERENCE_DOCUMENT_TAB_LABELS: Record<
	ReferenceDocumentTab,
	string
> = {
	all: "すべて",
	valid: "有効",
	pendingUpdate: "更新待ち",
};

export const REFERENCE_DOCUMENT_PAGE_SIZE = 20;

export type ReferenceDocumentListQueryState = {
	tab: ReferenceDocumentTab;
	q: string;
	offset: number;
};

const isTab = (value: string | null): value is ReferenceDocumentTab =>
	value !== null &&
	(REFERENCE_DOCUMENT_TABS as readonly string[]).includes(value);

export function parseReferenceDocumentListSearch(
	search: string,
): ReferenceDocumentListQueryState {
	const params = new URLSearchParams(search);
	const tab = params.get("tab");
	const offset = Number(params.get("offset") ?? "0");
	return {
		tab: isTab(tab) ? tab : "all",
		q: params.get("q") ?? "",
		offset: Number.isInteger(offset) && offset >= 0 ? offset : 0,
	};
}

export function buildReferenceDocumentListHref(
	tenantSlug: string,
	state: ReferenceDocumentListQueryState,
): string {
	const params = new URLSearchParams();
	if (state.tab !== "all") params.set("tab", state.tab);
	if (state.q !== "") params.set("q", state.q);
	if (state.offset > 0) params.set("offset", String(state.offset));
	const query = params.toString();
	const base = `/t/${encodeURIComponent(tenantSlug)}/reference-documents`;
	return query === "" ? base : `${base}?${query}`;
}

export const REFERENCE_DOCUMENT_READ_PERMISSIONS = [
	"recordConsultation",
	"reviewConsultation",
	"askQuestion",
	"manageReferenceDocuments",
] as const;

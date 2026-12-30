export const REFERENCE_DOCUMENT_DETAIL_PAGE_SIZE = 20;

// A passage number is the 1-based sequence of a paragraph.
export function parsePassageParameter(raw: string | null): number | null {
	if (raw === null || !/^[1-9]\d*$/.test(raw)) return null;
	return Number(raw);
}

export function parseOffsetParameter(raw: string | null): number | null {
	if (raw === null || !/^\d+$/.test(raw)) return null;
	return Number(raw);
}

// The first paragraph offset of the page that contains the given passage.
export function passageWindowOffsetOf(passage: number, limit: number): number {
	return Math.floor((passage - 1) / limit) * limit;
}

export function referenceDocumentDetailHrefOf(
	tenantSlug: string,
	referenceDocumentId: string,
	state: { passage: number | null; offset: number },
): string {
	const search = new URLSearchParams();
	if (state.passage !== null) search.set("passage", String(state.passage));
	if (state.offset > 0) search.set("offset", String(state.offset));
	const query = search.toString();
	return `/t/${tenantSlug}/reference-documents/${referenceDocumentId}${query === "" ? "" : `?${query}`}`;
}

export type PassagePager = {
	previousOffset: number | null;
	nextOffset: number | null;
};

export function passagePagerOf(input: {
	offset: number;
	limit: number;
	total: number;
}): PassagePager {
	return {
		previousOffset:
			input.offset > 0 ? Math.max(0, input.offset - input.limit) : null,
		nextOffset:
			input.offset + input.limit < input.total
				? input.offset + input.limit
				: null,
	};
}

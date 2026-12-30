import { describe, expect, it } from "vitest";
import {
	buildReferenceDocumentListHref,
	parseReferenceDocumentListSearch,
} from "./referenceDocumentList";

describe("parseReferenceDocumentListSearch", () => {
	it.each([
		{
			name: "empty search gives the defaults",
			search: "",
			expected: { tab: "all", q: "", offset: 0 },
		},
		{
			name: "valid tab, query and offset",
			search: "?tab=valid&q=%E8%A6%8B%E7%A9%8D&offset=20",
			expected: { tab: "valid", q: "見積", offset: 20 },
		},
		{
			name: "unknown tab falls back to all",
			search: "?tab=draft",
			expected: { tab: "all", q: "", offset: 0 },
		},
		{
			name: "negative offset falls back to 0",
			search: "?offset=-5",
			expected: { tab: "all", q: "", offset: 0 },
		},
		{
			name: "non-numeric offset falls back to 0",
			search: "?offset=abc",
			expected: { tab: "all", q: "", offset: 0 },
		},
	])("$name", ({ search, expected }) => {
		expect(parseReferenceDocumentListSearch(search)).toEqual(expected);
	});
});

describe("buildReferenceDocumentListHref", () => {
	it.each([
		{
			name: "default state has no query string",
			state: { tab: "all" as const, q: "", offset: 0 },
			href: "/t/sample-kintai/reference-documents",
		},
		{
			name: "every non-default state is in the URL",
			state: { tab: "pendingUpdate" as const, q: "CSVファイル", offset: 40 },
			href: "/t/sample-kintai/reference-documents?tab=pendingUpdate&q=CSV%E3%83%95%E3%82%A1%E3%82%A4%E3%83%AB&offset=40",
		},
	])("$name", ({ state, href }) => {
		expect(buildReferenceDocumentListHref("sample-kintai", state)).toBe(href);
	});
});

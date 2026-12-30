import { describe, expect, it } from "vitest";
import {
	consultationListPath,
	nextOffset,
	parseConsultationListQuery,
	previousOffset,
} from "./consultationListQuery";

describe("parseConsultationListQuery", () => {
	it.each([
		{ search: "", expected: { tab: "all", q: "", offset: 0 } },
		{
			search: "?tab=awaitingReview&q=%E9%A1%A7%E5%AE%A2&offset=20",
			expected: { tab: "awaitingReview", q: "顧客", offset: 20 },
		},
		{
			search: "?tab=draft&offset=-5",
			expected: { tab: "all", q: "", offset: 0 },
		},
		{ search: "?offset=abc", expected: { tab: "all", q: "", offset: 0 } },
	])("reads $search", ({ search, expected }) => {
		expect(parseConsultationListQuery(search)).toEqual(expected);
	});
});

describe("consultationListPath", () => {
	it.each([
		{
			query: { tab: "all", q: "", offset: 0 } as const,
			path: "/t/sample-kintai/consultations",
		},
		{
			query: { tab: "confirmed", q: "", offset: 0 } as const,
			path: "/t/sample-kintai/consultations?tab=confirmed",
		},
		{
			query: { tab: "all", q: "経費精算", offset: 40 } as const,
			path: "/t/sample-kintai/consultations?q=%E7%B5%8C%E8%B2%BB%E7%B2%BE%E7%AE%97&offset=40",
		},
	])("builds $path", ({ query, path }) => {
		expect(consultationListPath("sample-kintai", query)).toBe(path);
	});
});

describe("paging", () => {
	it.each([
		{ offset: 0, total: 0, previous: null, next: null },
		{ offset: 0, total: 21, previous: null, next: 20 },
		{ offset: 20, total: 21, previous: 0, next: null },
		{ offset: 40, total: 100, previous: 20, next: 60 },
	])("offset $offset of $total", ({ offset, total, previous, next }) => {
		expect(previousOffset(offset)).toBe(previous);
		expect(nextOffset(offset, total)).toBe(next);
	});
});

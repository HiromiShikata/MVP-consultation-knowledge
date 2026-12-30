import { describe, expect, it } from "vitest";
import {
	parseOffsetParameter,
	parsePassageParameter,
	passagePagerOf,
	passageWindowOffsetOf,
	referenceDocumentDetailHrefOf,
} from "./referenceDocumentDetail";

describe("parsePassageParameter", () => {
	it.each([
		{ name: "a positive integer is a passage", raw: "3", expected: 3 },
		{ name: "a missing parameter is no passage", raw: null, expected: null },
		{ name: "zero is not a passage", raw: "0", expected: null },
		{ name: "a negative number is not a passage", raw: "-1", expected: null },
		{ name: "a decimal is not a passage", raw: "1.5", expected: null },
		{ name: "text is not a passage", raw: "abc", expected: null },
	])("$name", ({ raw, expected }) => {
		expect(parsePassageParameter(raw)).toBe(expected);
	});
});

describe("parseOffsetParameter", () => {
	it.each([
		{ name: "zero is the first page", raw: "0", expected: 0 },
		{ name: "a missing parameter is no offset", raw: null, expected: null },
		{ name: "a negative offset is refused", raw: "-20", expected: null },
		{ name: "text is refused", raw: "next", expected: null },
	])("$name", ({ raw, expected }) => {
		expect(parseOffsetParameter(raw)).toBe(expected);
	});
});

describe("passageWindowOffsetOf", () => {
	it.each([
		{
			name: "passage 1 is on the first page",
			passage: 1,
			limit: 20,
			expected: 0,
		},
		{
			name: "passage 20 is still on the first page",
			passage: 20,
			limit: 20,
			expected: 0,
		},
		{
			name: "passage 21 starts the second page",
			passage: 21,
			limit: 20,
			expected: 20,
		},
		{
			name: "passage 45 is on the third page",
			passage: 45,
			limit: 20,
			expected: 40,
		},
	])("$name", ({ passage, limit, expected }) => {
		expect(passageWindowOffsetOf(passage, limit)).toBe(expected);
	});
});

describe("referenceDocumentDetailHrefOf", () => {
	it.each([
		{
			name: "a passage link keeps the passage in the query",
			state: { passage: 2, offset: 0 },
			href: "/t/sample-kintai/reference-documents/doc-1?passage=2",
		},
		{
			name: "a paged view keeps the offset",
			state: { passage: null, offset: 20 },
			href: "/t/sample-kintai/reference-documents/doc-1?offset=20",
		},
		{
			name: "the first page has no query",
			state: { passage: null, offset: 0 },
			href: "/t/sample-kintai/reference-documents/doc-1",
		},
	])("$name", ({ state, href }) => {
		expect(referenceDocumentDetailHrefOf("sample-kintai", "doc-1", state)).toBe(
			href,
		);
	});
});

describe("passagePagerOf", () => {
	it.each([
		{
			name: "the first page of a long document has only a next page",
			input: { offset: 0, limit: 20, total: 45 },
			expected: { previousOffset: null, nextOffset: 20 },
		},
		{
			name: "a middle page has both neighbours",
			input: { offset: 20, limit: 20, total: 45 },
			expected: { previousOffset: 0, nextOffset: 40 },
		},
		{
			name: "the last page has only a previous page",
			input: { offset: 40, limit: 20, total: 45 },
			expected: { previousOffset: 20, nextOffset: null },
		},
		{
			name: "a short document has no pager",
			input: { offset: 0, limit: 20, total: 3 },
			expected: { previousOffset: null, nextOffset: null },
		},
	])("$name", ({ input, expected }) => {
		expect(passagePagerOf(input)).toEqual(expected);
	});
});

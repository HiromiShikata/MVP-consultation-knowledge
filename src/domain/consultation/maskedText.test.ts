import { describe, expect, it } from "vitest";
import { maskedTextOf, rangesOverlap } from "./maskedText";

describe("maskedTextOf", () => {
	const cases: {
		name: string;
		text: string;
		ranges: { startChar: number; endChar: number }[];
		expected: string;
	}[] = [
		{
			name: "no ranges keeps the text",
			text: "北川です",
			ranges: [],
			expected: "北川です",
		},
		{
			name: "one range masks its characters",
			text: "北川です",
			ranges: [{ startChar: 0, endChar: 2 }],
			expected: "■■です",
		},
		{
			name: "overlapping ranges mask the union",
			text: "abcdef",
			ranges: [
				{ startChar: 0, endChar: 3 },
				{ startChar: 2, endChar: 5 },
			],
			expected: "■■■■■f",
		},
		{
			name: "range past the end is clipped",
			text: "abc",
			ranges: [{ startChar: 2, endChar: 9 }],
			expected: "ab■",
		},
		{
			name: "a surrogate pair counts as two units",
			text: "a𠮷b",
			ranges: [{ startChar: 1, endChar: 3 }],
			expected: "a■■b",
		},
	];
	it.each(cases)("$name", ({ text, ranges, expected }) => {
		expect(maskedTextOf(text, ranges)).toBe(expected);
	});
});

describe("rangesOverlap", () => {
	const cases: {
		name: string;
		first: number[];
		second: number[];
		expected: boolean;
	}[] = [
		{ name: "disjoint ranges", first: [0, 2], second: [2, 4], expected: false },
		{
			name: "touching at a boundary is not overlap",
			first: [3, 5],
			second: [0, 3],
			expected: false,
		},
		{
			name: "shared character overlaps",
			first: [0, 3],
			second: [2, 4],
			expected: true,
		},
		{
			name: "contained range overlaps",
			first: [0, 10],
			second: [3, 4],
			expected: true,
		},
	];
	it.each(cases)("$name", ({ first, second, expected }) => {
		expect(
			rangesOverlap(
				{ startChar: first[0], endChar: first[1] },
				{ startChar: second[0], endChar: second[1] },
			),
		).toBe(expected);
	});
});

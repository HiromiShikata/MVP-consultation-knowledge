import { describe, expect, it } from "vitest";
import type { ConsultationPassageMask } from "./types";
import { passageMasksAfterTextChange } from "./passageMaskRanges";

const maskOf = (
	startChar: number,
	endChar: number,
): ConsultationPassageMask => ({
	id: "mask-1",
	passageId: "passage-1",
	startChar,
	endChar,
	kind: "personName",
	source: "ai",
	decision: "accepted",
});

describe("passageMasksAfterTextChange", () => {
	const cases: {
		name: string;
		previousText: string;
		nextText: string;
		mask: ConsultationPassageMask;
		expected: number[];
	}[] = [
		{
			name: "keeps a mask before the changed text",
			previousText: "北川 xx ご家族",
			nextText: "北川 yyyy ご家族",
			mask: maskOf(0, 2),
			expected: [0, 2],
		},
		{
			name: "shifts a mask after the changed text by the length difference",
			previousText: "CSV列は北川様と決めます",
			nextText: "CSV列の順番は北川様と決めます",
			mask: maskOf(5, 7),
			expected: [8, 10],
		},
		{
			name: "expands a mask overlapping the changed text",
			previousText: "北川陽のご家族",
			nextText: "北川様のご家族",
			mask: maskOf(0, 3),
			expected: [0, 3],
		},
		{
			name: "insertion shifts a mask starting at the insertion boundary",
			previousText: "abXY",
			nextText: "ab12XY",
			mask: maskOf(2, 4),
			expected: [4, 6],
		},
		{
			name: "insertion inside a mask expands it around the insertion",
			previousText: "abXY",
			nextText: "ab12XY",
			mask: maskOf(1, 3),
			expected: [1, 5],
		},
		{
			name: "deletion shifts a mask after the deleted text",
			previousText: "ab12XY",
			nextText: "abXY",
			mask: maskOf(4, 6),
			expected: [2, 4],
		},
		{
			name: "drops a mask whose complete span was deleted",
			previousText: "ab12XY",
			nextText: "abXY",
			mask: maskOf(2, 4),
			expected: [],
		},
		{
			name: "keeps a mask spanning a complete replacement",
			previousText: "abcdef",
			nextText: "uvwxyz",
			mask: maskOf(0, 6),
			expected: [0, 6],
		},
		{
			name: "keeps ranges unchanged when text is unchanged",
			previousText: "same",
			nextText: "same",
			mask: maskOf(1, 3),
			expected: [1, 3],
		},
		{
			name: "does not split a surrogate pair when finding changed boundaries",
			previousText: "a𠮷bX",
			nextText: "a𠮷bYYX",
			mask: maskOf(1, 3),
			expected: [1, 3],
		},
		{
			name: "keeps the text between two separate corrections unmasked",
			previousText:
				"北川様のご担当者との相談は、ご参加の人数をまず確認させてください。",
			nextText:
				"佐藤様のご担当者との相談は、参加の人数を先に確認させてください。",
			mask: maskOf(0, 2),
			expected: [0, 2],
		},
		{
			name: "covers a whole name whose characters change order",
			previousText: "田中様と決めます",
			nextText: "中田様と決めます",
			mask: maskOf(0, 2),
			expected: [0, 2],
		},
		{
			name: "covers a correction that crosses the start of a mask",
			previousText: "次は北川様です",
			nextText: "次にお客様の北川様です",
			mask: maskOf(2, 4),
			expected: [6, 8],
		},
		{
			name: "shifts by every earlier correction",
			previousText: "CSV列は、項目一覧を確認してから、北川様へ伝えます",
			nextText: "CSV列の順番は、項目一覧を確認した後に、北川様へ伝えます",
			mask: maskOf(18, 20),
			expected: [21, 23],
		},
	];
	it.each(cases)("$name", ({ previousText, nextText, mask, expected }) => {
		const result = passageMasksAfterTextChange(previousText, nextText, [mask]);
		expect(
			result.map(({ startChar, endChar }) => [startChar, endChar]),
		).toEqual(expected.length === 0 ? [] : [expected]);
	});

	it("retains rejected masks when their ranges are adjusted", () => {
		const rejected = { ...maskOf(5, 7), decision: "rejected" as const };
		const result = passageMasksAfterTextChange(
			"CSV列は北川様と決めます",
			"CSV列の順番は北川様と決めます",
			[rejected],
		);
		expect(result[0]).toMatchObject({
			startChar: 8,
			endChar: 10,
			decision: "rejected",
		});
	});
});

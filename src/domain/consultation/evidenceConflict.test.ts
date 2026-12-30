import { describe, expect, it } from "vitest";
import {
	evidenceConflictHighLowSelect,
	evidenceConflictParse,
} from "./evidenceConflict";

describe("evidenceConflictParse", () => {
	it("retains distinct known pairs and rejects malformed or unknown pairs", () => {
		const cases = [
			{ input: null, expected: [] },
			{ input: "sales", expected: [] },
			{ input: [["sales", "accounting"]], expected: [["sales", "accounting"]] },
			{
				input: [
					["sales", "accounting"],
					["accounting", "sales"],
					["sales", "accounting"],
				],
				expected: [["sales", "accounting"]],
			},
			{
				input: [
					["sales", "unknown"],
					["unknown", "accounting"],
					["sales", "sales"],
					["sales"],
					["sales", "accounting", "unknown"],
					["sales", 4],
					null,
				],
				expected: [],
			},
			{
				input: [
					["sales", "accounting"],
					["accounting", "operations"],
					["sales", "operations"],
				],
				expected: [
					["sales", "accounting"],
					["accounting", "operations"],
					["sales", "operations"],
				],
			},
		];
		for (const testCase of cases) {
			expect(
				evidenceConflictParse(testCase.input, [
					"sales",
					"accounting",
					"operations",
				]),
			).toEqual(testCase.expected);
		}
	});
});

describe("evidenceConflictHighLowSelect", () => {
	it("selects high and low evidence pairs in either orientation", () => {
		const cases: {
			pairs: [string, string][];
			levels: ReadonlyMap<string, "high" | "medium" | "low">;
			expected: [string, string][];
		}[] = [
			{
				pairs: [
					["sales", "accounting"],
					["accounting", "operations"],
					["sales", "operations"],
				],
				levels: new Map([
					["sales", "high"],
					["accounting", "low"],
					["operations", "medium"],
				]),
				expected: [["sales", "accounting"]],
			},
			{
				pairs: [["accounting", "sales"]],
				levels: new Map([
					["sales", "high"],
					["accounting", "low"],
				]),
				expected: [["accounting", "sales"]],
			},
			{
				pairs: [["sales", "accounting"]],
				levels: new Map([["sales", "high"]]),
				expected: [],
			},
		];
		for (const testCase of cases) {
			expect(
				evidenceConflictHighLowSelect(testCase.pairs, testCase.levels),
			).toEqual(testCase.expected);
		}
	});
});

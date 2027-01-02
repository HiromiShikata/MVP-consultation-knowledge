import { describe, expect, it } from "vitest";
import {
	answerPreviewOf,
	cosineSimilarity,
	EVIDENCE_MAX_COUNT,
	oneCandidatePerText,
	parseQuestionText,
	rankEvidence,
	timeLabelOf,
} from "./questionRules";

describe("parseQuestionText", () => {
	const cases: { name: string; input: unknown; expected: string | null }[] = [
		{ name: "accepts one character", input: "a", expected: "a" },
		{
			name: "accepts 300 characters",
			input: "あ".repeat(300),
			expected: "あ".repeat(300),
		},
		{ name: "rejects 301 characters", input: "あ".repeat(301), expected: null },
		{ name: "rejects the empty string", input: "", expected: null },
		{ name: "rejects whitespace only", input: "  \n ", expected: null },
		{ name: "rejects a number", input: 12, expected: null },
		{ name: "rejects null", input: null, expected: null },
	];
	it.each(cases)("$name", ({ input, expected }) => {
		expect(parseQuestionText(input)).toBe(expected);
	});
});

describe("answerPreviewOf", () => {
	const cases: {
		name: string;
		input: string | null;
		expected: string | null;
	}[] = [
		{ name: "null stays null", input: null, expected: null },
		{
			name: "short text is kept",
			input: "期限は三日前です",
			expected: "期限は三日前です",
		},
		{
			name: "text is cut at 60 characters",
			input: "あ".repeat(61),
			expected: "あ".repeat(60),
		},
	];
	it.each(cases)("$name", ({ input, expected }) => {
		expect(answerPreviewOf(input)).toBe(expected);
	});
});

describe("cosineSimilarity", () => {
	const cases: {
		name: string;
		left: number[];
		right: number[];
		expected: number;
	}[] = [
		{ name: "same direction", left: [1, 2], right: [2, 4], expected: 1 },
		{ name: "orthogonal", left: [1, 0], right: [0, 1], expected: 0 },
		{ name: "opposite", left: [1, 0], right: [-1, 0], expected: -1 },
		{
			name: "zero vector gives zero",
			left: [0, 0],
			right: [1, 1],
			expected: 0,
		},
	];
	it.each(cases)("$name", ({ left, right, expected }) => {
		expect(cosineSimilarity(left, right)).toBeCloseTo(expected, 10);
	});

	it("throws when dimensions differ instead of hiding the mismatch", () => {
		expect(() => cosineSimilarity([1, 0], [1, 0, 0])).toThrow(
			"embedding dimensions differ",
		);
	});
});

describe("rankEvidence", () => {
	const item = (passageId: string, vector: number[]) => ({ passageId, vector });

	it("keeps scores at or above 0.3, highest first, ties by id", () => {
		const ranked = rankEvidence(
			[1, 0],
			[
				item("b", [1, 0]),
				item("a", [1, 0]),
				item("c", [0.4, Math.sqrt(0.84)]),
				item("d", [0.2, Math.sqrt(0.96)]),
			],
		);
		expect(ranked.map((scored) => scored.evidence.passageId)).toEqual([
			"a",
			"b",
			"c",
		]);
	});

	it("returns at most 40 evidence items", () => {
		expect(EVIDENCE_MAX_COUNT).toBe(40);
		const candidates = (count: number) =>
			Array.from({ length: count }, (_, index) =>
				item(`p-${String(index).padStart(2, "0")}`, [1, 0]),
			);
		expect(rankEvidence([1, 0], candidates(41))).toHaveLength(40);
		expect(rankEvidence([1, 0], candidates(40))).toHaveLength(40);
		expect(rankEvidence([1, 0], candidates(39))).toHaveLength(39);
	});

	it("returns nothing when no candidate reaches the threshold", () => {
		expect(rankEvidence([1, 0], [item("x", [0, 1])])).toEqual([]);
	});
});

describe("oneCandidatePerText", () => {
	const OLD = "2026-01-01T00:00:00.000Z";
	const NEW = "2026-06-01T00:00:00.000Z";
	const at = (
		passageId: string,
		text: string,
		parentId = "consultation-1",
		recordedAt = NEW,
	) => ({ passageId, parentId, recordedAt, text });
	const cases: {
		name: string;
		input: ReturnType<typeof at>[];
		expectedIds: string[];
	}[] = [
		{
			name: "keeps distinct texts",
			input: [at("b", "x"), at("a", "y")],
			expectedIds: ["a", "b"],
		},
		{
			name: "keeps the copy from the most recent consultation",
			input: [
				at("a", "x", "consultation-old", OLD),
				at("z", "x", "consultation-new", NEW),
			],
			expectedIds: ["z"],
		},
		{
			name: "keeps the most recent copy whatever the input order",
			input: [
				at("z", "x", "consultation-new", NEW),
				at("a", "x", "consultation-old", OLD),
			],
			expectedIds: ["z"],
		},
		{
			name: "on the same date keeps the smallest consultation ID before the passage ID",
			input: [at("a", "x", "consultation-2"), at("z", "x", "consultation-1")],
			expectedIds: ["z"],
		},
		{
			name: "within one consultation keeps the smallest passage ID",
			input: [at("c", "x"), at("a", "x"), at("b", "y")],
			expectedIds: ["a", "b"],
		},
		{ name: "returns nothing for nothing", input: [], expectedIds: [] },
	];
	it.each(cases)("$name", ({ input, expectedIds }) => {
		expect(
			oneCandidatePerText(input)
				.map((candidate) => candidate.passageId)
				.sort(),
		).toEqual(expectedIds);
	});

	it("lets duplicates of one text count once toward the 16-item limit", () => {
		const candidates = Array.from({ length: 20 }, (_, index) => ({
			...at(`p-${String(index).padStart(2, "0")}`, `text-${index % 10}`),
			vector: [1, 0],
		}));
		expect(rankEvidence([1, 0], oneCandidatePerText(candidates))).toHaveLength(
			10,
		);
	});
});

describe("timeLabelOf", () => {
	const cases: { name: string; startMs: number; expected: string }[] = [
		{ name: "zero", startMs: 0, expected: "0:00" },
		{ name: "18 seconds", startMs: 18_000, expected: "0:18" },
		{ name: "one minute with a fraction", startMs: 65_999, expected: "1:05" },
		{ name: "over an hour", startMs: 3_723_000, expected: "1:02:03" },
	];
	it.each(cases)("$name", ({ startMs, expected }) => {
		expect(timeLabelOf(startMs)).toBe(expected);
	});
});

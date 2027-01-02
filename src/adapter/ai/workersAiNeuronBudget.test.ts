import { describe, expect, it } from "vitest";
import {
	estimateNeurons,
	estimateRequestNeurons,
	isDailyNeuronLimitReached,
	startOfUtcDayIso,
	sumEstimatedNeurons,
} from "./workersAiNeuronBudget";

describe("estimateNeurons", () => {
	it.each([
		{
			name: "one audio minute of transcription",
			row: {
				operation: "transcription" as const,
				inputUnits: 1,
				outputUnits: 0,
			},
			expected: 46.64,
		},
		{
			name: "one million embedding input units",
			row: {
				operation: "embedding" as const,
				inputUnits: 1_000_000,
				outputUnits: 0,
			},
			expected: 155,
		},
		{
			name: "one million Gemma input and output units",
			row: {
				operation: "summary" as const,
				inputUnits: 1_000_000,
				outputUnits: 1_000_000,
			},
			expected: 9091 + 27273,
		},
	])("$name", ({ row, expected }) => {
		expect(estimateNeurons(row)).toBeCloseTo(expected, 6);
	});

	it("sums the rows and compares with the daily limit", () => {
		const total = sumEstimatedNeurons([
			{ operation: "transcription", inputUnits: 100, outputUnits: 0 },
		]);
		expect(total).toBeCloseTo(4664, 6);
		expect(isDailyNeuronLimitReached(8999.9)).toBe(false);
		expect(isDailyNeuronLimitReached(9000)).toBe(true);
	});
});

describe("startOfUtcDayIso", () => {
	it.each([
		{ now: "2026-12-29T00:00:00.001Z", expected: "2026-12-29T00:00:00.000Z" },
		{ now: "2026-12-29T00:00:00.000Z", expected: "2026-12-29T00:00:00.000Z" },
		{ now: "2026-12-28T23:59:59.999Z", expected: "2026-12-28T00:00:00.000Z" },
	])("maps $now to the UTC day start $expected", ({ now, expected }) => {
		expect(startOfUtcDayIso(now)).toBe(expected);
	});
});

describe("daily limit across UTC reset", () => {
	it("keeps the 9000-neuron stop before midnight and starts a new day at midnight", () => {
		const beforeReset = startOfUtcDayIso("2026-12-28T23:59:59.999Z");
		const afterReset = startOfUtcDayIso("2026-12-29T00:00:00.000Z");
		expect(beforeReset).toBe("2026-12-28T00:00:00.000Z");
		expect(afterReset).toBe("2026-12-29T00:00:00.000Z");
		expect(isDailyNeuronLimitReached(9000)).toBe(true);
		expect(isDailyNeuronLimitReached(0)).toBe(false);
	});
});

describe("request reservations", () => {
	it("includes system and user message bytes plus the full output limit", () => {
		const request = {
			messages: [
				{ role: "system", content: "指示" },
				{ role: "user", content: "質問" },
			],
			max_completion_tokens: 2048,
		};
		const bytes = new TextEncoder().encode(JSON.stringify(request)).length;
		expect(estimateRequestNeurons("answer", request)).toBeCloseTo(
			((bytes * 2 + 1024) * 9091 + 2048 * 27273) / 1_000_000,
			10,
		);
		expect(() => estimateRequestNeurons("answer", { messages: [] })).toThrow(
			"Missing output token limit",
		);
	});
	it("accounts for each embedding item and the audio duration", () => {
		const request = { input: ["あ", "い"] };
		const bytes = new TextEncoder().encode(JSON.stringify(request)).length;
		expect(estimateRequestNeurons("embedding", request)).toBeCloseTo(
			((bytes * 2 + 2048) * 155) / 1_000_000,
			10,
		);
		expect(estimateRequestNeurons("transcription", {}, 0.5)).toBeCloseTo(
			46.64 / 2,
			10,
		);
		expect(() => estimateRequestNeurons("transcription", {}, 0)).toThrow(
			"Invalid audio duration",
		);
	});
});

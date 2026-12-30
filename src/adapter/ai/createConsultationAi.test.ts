import { describe, expect, it } from "vitest";
import { FixtureConsultationAi } from "./FixtureConsultationAi";
import {
	createConsultationAi,
	parseConsultationAiMode,
} from "./createConsultationAi";
import { WorkersAiConsultationAi } from "./WorkersAiConsultationAi";

const workersAi = {
	run: async () => ({}),
	reserveNeurons: async () => true,
	logError: () => undefined,
};

describe("parseConsultationAiMode", () => {
	it.each([
		{ value: "fixture", expected: "fixture" },
		{ value: "workersAi", expected: "workersAi" },
		{ value: "Fixture", expected: "throws" },
		{ value: undefined, expected: "throws" },
	])("parses $value", ({ value, expected }) => {
		if (expected === "throws")
			expect(() => parseConsultationAiMode(value)).toThrow("AI_MODE");
		else expect(parseConsultationAiMode(value)).toBe(expected);
	});
});

describe("createConsultationAi", () => {
	it.each([
		{
			mode: "fixture" as const,
			nodeEnv: undefined,
			expected: FixtureConsultationAi,
		},
		{
			mode: "fixture" as const,
			nodeEnv: "development",
			expected: FixtureConsultationAi,
		},
		{
			mode: "workersAi" as const,
			nodeEnv: "production",
			expected: WorkersAiConsultationAi,
		},
	])(
		"builds the $mode implementation for NODE_ENV $nodeEnv",
		({ mode, nodeEnv, expected }) => {
			expect(createConsultationAi({ mode, nodeEnv, workersAi })).toBeInstanceOf(
				expected,
			);
		},
	);

	it("refuses the fixture implementation under NODE_ENV=production", () => {
		expect(() =>
			createConsultationAi({
				mode: "fixture",
				nodeEnv: "production",
				workersAi: null,
			}),
		).toThrow("AI_MODE=fixture is not allowed");
	});

	it("refuses workersAi mode without the binding", () => {
		expect(() =>
			createConsultationAi({
				mode: "workersAi",
				nodeEnv: undefined,
				workersAi: null,
			}),
		).toThrow("AI binding");
	});
});

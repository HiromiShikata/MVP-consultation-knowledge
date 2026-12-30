import { describe, expect, it } from "vitest";
import {
	consultationDetailHref,
	parseConsultationDetailTab,
} from "./consultationDetailTab";

describe("parseConsultationDetailTab", () => {
	const cases: { name: string; value: string | null; expected: string }[] = [
		{
			name: "missing query is the transcript",
			value: null,
			expected: "transcript",
		},
		{ name: "a known tab is kept", value: "summary", expected: "summary" },
		{
			name: "an unknown tab falls back to the transcript",
			value: "question",
			expected: "transcript",
		},
	];
	it.each(cases)("$name", ({ value, expected }) => {
		expect(parseConsultationDetailTab(value)).toBe(expected);
	});
});

describe("consultationDetailHref", () => {
	const cases: {
		name: string;
		state: {
			tab: "transcript" | "recording" | "summary";
			passageId: string | null;
		};
		expected: string;
	}[] = [
		{
			name: "tab only",
			state: { tab: "summary", passageId: null },
			expected: "/t/sample-kintai/consultations/c1?tab=summary",
		},
		{
			name: "tab with the selected passage",
			state: { tab: "transcript", passageId: "p2" },
			expected: "/t/sample-kintai/consultations/c1?tab=transcript&passage=p2",
		},
	];
	it.each(cases)("$name", ({ state, expected }) => {
		expect(
			consultationDetailHref("/t/sample-kintai/consultations/c1", state),
		).toBe(expected);
	});
});

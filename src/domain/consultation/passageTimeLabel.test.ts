import { describe, expect, it } from "vitest";
import { passageTimeLabel } from "./passageTimeLabel";

describe("passageTimeLabel", () => {
	const cases: { name: string; startMs: number; expected: string }[] = [
		{ name: "zero", startMs: 0, expected: "0:00" },
		{
			name: "under a minute truncates to seconds",
			startMs: 59_999,
			expected: "0:59",
		},
		{
			name: "minutes and seconds",
			startMs: 18 * 60_000 + 42_000,
			expected: "18:42",
		},
		{
			name: "one hour switches to h:mm:ss",
			startMs: 3_600_000 + 5_000,
			expected: "1:00:05",
		},
	];
	it.each(cases)("$name", ({ startMs, expected }) => {
		expect(passageTimeLabel(startMs)).toBe(expected);
	});
});

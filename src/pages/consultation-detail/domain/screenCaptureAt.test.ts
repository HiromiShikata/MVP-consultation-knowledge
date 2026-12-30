import { describe, expect, it } from "vitest";
import { type ScreenCaptureItem, screenCaptureAt } from "./screenCaptureAt";

const captures: ScreenCaptureItem[] = [
	{ sequence: 1, offsetMs: 0, url: "/capture/1" },
	{ sequence: 2, offsetMs: 60_000, url: "/capture/2" },
];

describe("screenCaptureAt", () => {
	const cases: {
		name: string;
		captures: ScreenCaptureItem[];
		timeMs: number;
		expected: number | null;
	}[] = [
		{
			name: "no captures gives none",
			captures: [],
			timeMs: 5_000,
			expected: null,
		},
		{
			name: "a time inside the first capture keeps the first",
			captures,
			timeMs: 18_000,
			expected: 1,
		},
		{
			name: "a time exactly at a capture offset shows that capture",
			captures,
			timeMs: 60_000,
			expected: 2,
		},
		{
			name: "a time after the last capture keeps the last",
			captures,
			timeMs: 170_000,
			expected: 2,
		},
		{
			name: "a time before every capture falls back to the earliest",
			captures: [{ sequence: 1, offsetMs: 30_000, url: "/capture/1" }],
			timeMs: 4_000,
			expected: 1,
		},
		{
			name: "captures given out of order still pick by offset",
			captures: [captures[1], captures[0]],
			timeMs: 61_000,
			expected: 2,
		},
	];

	it("picks the capture on screen for every case", () => {
		for (const { captures: input, timeMs, expected } of cases) {
			expect(screenCaptureAt(input, timeMs)?.sequence ?? null, timeMs).toBe(
				expected,
			);
		}
	});
});

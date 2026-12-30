import { describe, expect, it } from "vitest";
import {
	chunkStartsOf,
	formatClock,
	locateTime,
	totalSecondsOf,
} from "./recordingTimeline";

describe("chunkStartsOf", () => {
	it.each([
		{ name: "no chunk", durations: [], expected: [] },
		{ name: "one chunk", durations: [60], expected: [0] },
		{
			name: "three chunks of a whole recording",
			durations: [60, 60, 53.77],
			expected: [0, 60, 120],
		},
	])("$name", ({ durations, expected }) => {
		expect(chunkStartsOf(durations)).toEqual(expected);
	});
});

describe("totalSecondsOf", () => {
	it("adds every chunk length", () => {
		expect(totalSecondsOf([60, 60, 53.77])).toBeCloseTo(173.77, 5);
	});
});

describe("locateTime", () => {
	const durations = [60, 60, 54];
	it.each([
		{
			name: "the start of the recording",
			seconds: 0,
			expected: { index: 0, offsetSeconds: 0 },
		},
		{
			name: "inside the first chunk",
			seconds: 59.5,
			expected: { index: 0, offsetSeconds: 59.5 },
		},
		{
			name: "the boundary starts the next chunk at its beginning",
			seconds: 60,
			expected: { index: 1, offsetSeconds: 0 },
		},
		{
			name: "a passage at 2:08 is 8 seconds into the third chunk",
			seconds: 128,
			expected: { index: 2, offsetSeconds: 8 },
		},
		{
			name: "a time before the start is clamped to the start",
			seconds: -3,
			expected: { index: 0, offsetSeconds: 0 },
		},
		{
			name: "a time after the end is clamped to the end of the last chunk",
			seconds: 500,
			expected: { index: 2, offsetSeconds: 54 },
		},
	])("$name", ({ seconds, expected }) => {
		expect(locateTime(durations, seconds)).toEqual(expected);
	});
});

describe("formatClock", () => {
	it.each([
		{ seconds: 0, expected: "0:00" },
		{ seconds: 128.9, expected: "2:08" },
		{ seconds: 174, expected: "2:54" },
		{ seconds: 3723, expected: "1:02:03" },
	])("formats $seconds seconds as $expected", ({ seconds, expected }) => {
		expect(formatClock(seconds)).toBe(expected);
	});
});

import { describe, expect, it } from "vitest";
import { captionVttOf } from "./captionVtt";

describe("captionVttOf", () => {
	const cases: {
		name: string;
		cues: { startSeconds: number; endSeconds: number; text: string }[];
		expected: string;
	}[] = [
		{ name: "no cues is a header only", cues: [], expected: "WEBVTT\n\n" },
		{
			name: "cues get hh:mm:ss.mmm timestamps",
			cues: [{ startSeconds: 18.5, endSeconds: 35, text: "勤怠設定は白です" }],
			expected: "WEBVTT\n\n00:00:18.500 --> 00:00:35.000\n勤怠設定は白です\n\n",
		},
		{
			name: "times past an hour carry into the hour field",
			cues: [{ startSeconds: 3725.25, endSeconds: 3730, text: "x" }],
			expected: "WEBVTT\n\n01:02:05.250 --> 01:02:10.000\nx\n\n",
		},
	];
	it.each(cases)("$name", ({ cues, expected }) => {
		expect(captionVttOf(cues)).toBe(expected);
	});
});

import { describe, expect, it } from "vitest";
import {
	changeScore,
	decideScreenCapture,
	SCREEN_CAPTURE_INTERVAL_MS,
} from "./screenCaptureTrigger";

const frame = (value: number) => new Uint8Array(16).fill(value);

describe("changeScore", () => {
	it.each([
		{
			name: "identical frames",
			next: frame(10),
			previous: frame(10),
			expected: 0,
		},
		{
			name: "a uniform shift",
			next: frame(20),
			previous: frame(10),
			expected: 10,
		},
		{
			name: "frames of different size",
			next: new Uint8Array(4),
			previous: frame(0),
			expected: Number.POSITIVE_INFINITY,
		},
	])("scores $name", ({ next, previous, expected }) => {
		expect(changeScore(previous, next)).toBe(expected);
	});
});

describe("decideScreenCapture", () => {
	it.each([
		{
			name: "the first frame",
			previous: null,
			msSinceLastCapture: null,
			next: frame(0),
			expected: { capture: true, reason: "interval" },
		},
		{
			name: "a changed screen",
			previous: frame(0),
			msSinceLastCapture: 1000,
			next: frame(100),
			expected: { capture: true, reason: "changed" },
		},
		{
			name: "an unchanged screen within the interval",
			previous: frame(0),
			msSinceLastCapture: 1000,
			next: frame(0),
			expected: { capture: false },
		},
		{
			name: "an unchanged screen after the interval",
			previous: frame(0),
			msSinceLastCapture: SCREEN_CAPTURE_INTERVAL_MS,
			next: frame(0),
			expected: { capture: true, reason: "interval" },
		},
	])(
		"decides for $name",
		({ previous, msSinceLastCapture, next, expected }) => {
			expect(
				decideScreenCapture({ previous, msSinceLastCapture, next }),
			).toEqual(expected);
		},
	);
});

import { describe, expect, it } from "vitest";
import { captionCuesFor } from "./captionCuesFor";

describe("captionCuesFor", () => {
	it("keeps a boundary-spanning utterance visible in both chunks", () => {
		const passages = [
			{ startMs: 58_000, endMs: 62_000, text: "sample", maskedText: "sample" },
		];
		expect(captionCuesFor(passages, 0)).toEqual([
			{ startSeconds: 58, endSeconds: 60, text: "sample" },
		]);
		expect(captionCuesFor(passages, 60_000)).toEqual([
			{ startSeconds: 0, endSeconds: 2, text: "sample" },
		]);
		expect(captionCuesFor(passages, 120_000)).toEqual([]);
	});
});

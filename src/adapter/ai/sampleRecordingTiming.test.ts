import { describe, expect, it } from "vitest";
import sampleData from "../../../scripts/sample.json";

/** Gap in milliseconds between a turn's end and the next turn's start in the cut recording. */
const CONSULTATION_1_GAP_MS = 550;

describe("sample recording timings", () => {
	it.each(sampleData.scripts.map((script) => [script.id, script] as const))(
		"keeps the turn timings of %s ascending and ends at the duration",
		(_id, script) => {
			const { timing_ms: starts, end_timing_ms: ends } = script;
			expect(starts.length).toBe(ends.length);
			starts.forEach((start, index) => {
				expect(ends[index]).toBeGreaterThan(start);
				if (index > 0) expect(start).toBeGreaterThan(starts[index - 1]);
			});
			expect(ends[ends.length - 1]).toBe(script.duration_ms);
		},
	);

	it("leaves a silent gap of 550 ms between the turns of consultation 1", () => {
		const { timing_ms: starts, end_timing_ms: ends } = sampleData.scripts[0];
		expect(sampleData.scripts[0].id).toBe("consultation-1");
		for (let index = 0; index + 1 < starts.length; index++)
			expect(starts[index + 1] - ends[index]).toBe(CONSULTATION_1_GAP_MS);
	});
});

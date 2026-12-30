import { describe, expect, it } from "vitest";
import { experienceYearsAt } from "./experienceYears";

describe("experienceYearsAt", () => {
	it("uses the UTC calendar year and rejects missing or invalid values", () => {
		const cases: {
			experienceStartYear: number | null;
			atIso: string;
			expected: number | null;
		}[] = [
			{ experienceStartYear: 2020, atIso: "2026-06-15T12:00:00Z", expected: 6 },
			{ experienceStartYear: 2026, atIso: "2026-01-01T00:00:00Z", expected: 0 },
			{
				experienceStartYear: 2023,
				atIso: "2026-01-01T00:30:00+02:00",
				expected: 2,
			},
			{
				experienceStartYear: 2023,
				atIso: "2025-12-31T23:30:00-02:00",
				expected: 3,
			},
			{
				experienceStartYear: null,
				atIso: "2026-06-15T12:00:00Z",
				expected: null,
			},
			{
				experienceStartYear: 2027,
				atIso: "2026-06-15T12:00:00Z",
				expected: null,
			},
			{
				experienceStartYear: 2020.5,
				atIso: "2026-06-15T12:00:00Z",
				expected: null,
			},
			{ experienceStartYear: 0, atIso: "2026-06-15T12:00:00Z", expected: null },
			{
				experienceStartYear: -1,
				atIso: "2026-06-15T12:00:00Z",
				expected: null,
			},
			{
				experienceStartYear: Number.NaN,
				atIso: "2026-06-15T12:00:00Z",
				expected: null,
			},
			{ experienceStartYear: 2020, atIso: "not-a-date", expected: null },
		];
		for (const testCase of cases) {
			expect(
				experienceYearsAt(testCase.experienceStartYear, testCase.atIso),
			).toBe(testCase.expected);
		}
	});
});

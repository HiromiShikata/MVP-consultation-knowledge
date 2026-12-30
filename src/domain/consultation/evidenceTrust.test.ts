import { describe, expect, it } from "vitest";
import { evidenceTrustAssess } from "./evidenceTrust";

describe("evidenceTrustAssess", () => {
	it("assesses evidence using the experience threshold and independent confirmation", () => {
		const cases = [
			{
				input: {
					kind: "statement" as const,
					experienceYears: 3,
					speakerUserId: "sales",
					confirmedByUserId: "accounting",
				},
				threshold: 3,
				level: "high",
			},
			{
				input: {
					kind: "statement" as const,
					experienceYears: 3,
					speakerUserId: "sales",
					confirmedByUserId: null,
				},
				threshold: 3,
				level: "medium",
			},
			{
				input: {
					kind: "statement" as const,
					experienceYears: 3,
					speakerUserId: "sales",
					confirmedByUserId: "sales",
				},
				threshold: 3,
				level: "medium",
			},
			{
				input: {
					kind: "statement" as const,
					experienceYears: 2,
					speakerUserId: "sales",
					confirmedByUserId: "accounting",
				},
				threshold: 3,
				level: "low",
			},
			{
				input: {
					kind: "statement" as const,
					experienceYears: 3,
					speakerUserId: "sales",
					confirmedByUserId: "accounting",
				},
				threshold: 4,
				level: "low",
			},
			{
				input: {
					kind: "statement" as const,
					experienceYears: null,
					speakerUserId: "sales",
					confirmedByUserId: "accounting",
				},
				threshold: 3,
				level: "low",
				reason: "経験年数の記録がありません",
			},
			{
				input: {
					kind: "document" as const,
					isCurrentVersion: true,
					isOfficial: true,
				},
				threshold: 3,
				level: "high",
			},
			{
				input: {
					kind: "document" as const,
					isCurrentVersion: false,
					isOfficial: true,
				},
				threshold: 3,
				level: "medium",
				reason: "新しい版",
			},
		];
		for (const testCase of cases) {
			const result = evidenceTrustAssess(testCase.input, testCase.threshold);
			expect(result.level).toBe(testCase.level);
			expect(result.reason).toMatch(/[ぁ-んァ-ン一-龠]/);
			if (testCase.reason) expect(result.reason).toContain(testCase.reason);
		}
	});

	it("uses three years as the default threshold", () => {
		expect(
			evidenceTrustAssess({
				kind: "statement",
				experienceYears: 3,
				speakerUserId: "sales",
				confirmedByUserId: null,
			}).level,
		).toBe("medium");
		expect(
			evidenceTrustAssess({
				kind: "statement",
				experienceYears: 2,
				speakerUserId: "sales",
				confirmedByUserId: null,
			}).level,
		).toBe("low");
	});
	it("does not present missing document provenance as an established new version", () => {
		const unknown = evidenceTrustAssess({
			kind: "document",
			isCurrentVersion: null,
			isOfficial: null,
		});
		expect(unknown.level).toBe("low");
		expect(unknown.reason).not.toContain("新しい版");
		const old = evidenceTrustAssess({
			kind: "document",
			isCurrentVersion: false,
			isOfficial: null,
		});
		expect(old.level).toBe("medium");
		expect(old.reason).toContain("新しい版");
	});
});

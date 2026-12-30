import { describe, expect, it } from "vitest";
import { evidenceConflictAnswerSupported } from "./evidenceConflict";
import type { EvidenceTrust } from "./evidenceTrust";

const levels = new Map<string, EvidenceTrust["level"]>([
	["official", "high"],
	["experienced", "medium"],
	["unverified", "low"],
	["other-low", "low"],
]);

describe("evidenceConflictAnswerSupported", () => {
	it.each([
		["official", "unverified"],
		["experienced", "unverified"],
		["official", "experienced"],
	] as const)(
		"requires %s when conflicting lower-trust %s is cited",
		(higher, lower) => {
			expect(
				evidenceConflictAnswerSupported([lower], [[higher, lower]], levels),
			).toBe(false);
			expect(
				evidenceConflictAnswerSupported([lower], [[lower, higher]], levels),
			).toBe(false);
			expect(
				evidenceConflictAnswerSupported(
					[lower, higher],
					[[higher, lower]],
					levels,
				),
			).toBe(true);
			expect(
				evidenceConflictAnswerSupported([higher], [[higher, lower]], levels),
			).toBe(true);
		},
	);

	it("rejects citations whose IDs are not known", () => {
		expect(evidenceConflictAnswerSupported(["unknown"], [], levels)).toBe(
			false,
		);
		expect(
			evidenceConflictAnswerSupported(["official", "unknown"], [], levels),
		).toBe(false);
	});

	it("allows either or both sides of an equal-trust conflict", () => {
		const pairs: [string, string][] = [["unverified", "other-low"]];
		expect(evidenceConflictAnswerSupported(["unverified"], pairs, levels)).toBe(
			true,
		);
		expect(evidenceConflictAnswerSupported(["other-low"], pairs, levels)).toBe(
			true,
		);
		expect(
			evidenceConflictAnswerSupported(
				["unverified", "other-low"],
				pairs,
				levels,
			),
		).toBe(true);
	});

	it("ignores conflicts when neither source is cited", () => {
		expect(
			evidenceConflictAnswerSupported(
				["experienced"],
				[["official", "unverified"]],
				levels,
			),
		).toBe(true);
		expect(
			evidenceConflictAnswerSupported([], [["official", "unverified"]], levels),
		).toBe(true);
	});

	it("requires each higher-trust counterpart for a lower source in multiple conflicts", () => {
		const pairs: [string, string][] = [
			["official", "unverified"],
			["experienced", "unverified"],
		];
		expect(
			evidenceConflictAnswerSupported(
				["unverified", "official"],
				pairs,
				levels,
			),
		).toBe(false);
		expect(
			evidenceConflictAnswerSupported(
				["unverified", "official", "experienced"],
				pairs,
				levels,
			),
		).toBe(true);
	});
});

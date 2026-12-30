import { describe, expect, it } from "vitest";
import {
	allParticipantsConsented,
	type ConsentDecision,
	consultationPath,
	tenantSlugFromPath,
} from "./recordingView";

describe("tenantSlugFromPath", () => {
	it.each([
		{
			path: "/t/sample-kintai/consultations/c1/recording",
			expected: "sample-kintai",
		},
		{ path: "/t/sample-kintai/home", expected: "sample-kintai" },
		{ path: "/login", expected: "" },
	])("reads the tenant slug from $path", ({ path, expected }) => {
		expect(tenantSlugFromPath(path)).toBe(expected);
	});
});

describe("consultationPath", () => {
	it.each([
		{ suffix: "", expected: "/t/sample-kintai/consultations/c1" },
		{
			suffix: "/consent",
			expected: "/t/sample-kintai/consultations/c1/consent",
		},
	])("builds the path with suffix $suffix", ({ suffix, expected }) => {
		expect(consultationPath("sample-kintai", "c1", suffix)).toBe(expected);
	});
});

describe("allParticipantsConsented", () => {
	const cases: {
		name: string;
		decisions: ConsentDecision[];
		expected: boolean;
	}[] = [
		{ name: "no participant", decisions: [], expected: false },
		{ name: "one granted", decisions: ["granted"], expected: true },
		{
			name: "one granted and one not",
			decisions: ["granted", "pending"],
			expected: false,
		},
		{ name: "all granted", decisions: ["granted", "granted"], expected: true },
	];
	it.each(cases)("is $expected for $name", ({ decisions, expected }) => {
		expect(
			allParticipantsConsented(
				decisions.map((decision) => ({ consent: { decision } })),
			),
		).toBe(expected);
	});
});

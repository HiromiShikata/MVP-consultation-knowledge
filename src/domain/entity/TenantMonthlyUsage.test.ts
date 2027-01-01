import { describe, expect, test } from "vitest";
import { toUtcMonth } from "./TenantMonthlyUsage";

describe("toUtcMonth", () => {
	test.each([
		{ instant: "2026-01-31T23:59:59.999Z", expected: "2026-01" },
		{ instant: "2026-02-01T00:00:00.000Z", expected: "2026-02" },
		{ instant: "2025-12-31T23:59:59.999Z", expected: "2025-12" },
		{ instant: "2027-01-01T00:00:00.000Z", expected: "2027-01" },
	])("maps $instant to the UTC month $expected", ({ instant, expected }) => {
		expect(toUtcMonth(new Date(instant))).toBe(expected);
	});
});

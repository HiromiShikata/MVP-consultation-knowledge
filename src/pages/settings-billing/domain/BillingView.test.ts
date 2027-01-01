import { describe, expect, it } from "vitest";
import {
	billingActionsOf,
	nextRenewalIso,
	recordingHoursLimitLabel,
	recordingHoursUsedLabel,
} from "./BillingView";

describe("billingActionsOf", () => {
	it.each([
		{
			status: null,
			expected: {
				cancel: false,
				withdraw: false,
				portal: false,
				checkout: false,
			},
		},
		{
			status: "active" as const,
			expected: {
				cancel: true,
				withdraw: false,
				portal: true,
				checkout: false,
			},
		},
		{
			status: "cancelScheduled" as const,
			expected: {
				cancel: false,
				withdraw: true,
				portal: true,
				checkout: false,
			},
		},
		{
			status: "paymentFailed" as const,
			expected: {
				cancel: false,
				withdraw: false,
				portal: true,
				checkout: false,
			},
		},
		{
			status: "awaitingPayment" as const,
			expected: {
				cancel: false,
				withdraw: false,
				portal: false,
				checkout: true,
			},
		},
		{
			status: "ended" as const,
			expected: {
				cancel: false,
				withdraw: false,
				portal: false,
				checkout: true,
			},
		},
	])("returns actions for $status", ({ status, expected }) => {
		expect(billingActionsOf(status)).toEqual(expected);
	});
});

describe("recordingHoursUsedLabel", () => {
	it.each([
		{ seconds: 73440, expected: "20.4" },
		{ seconds: 108000, expected: "30" },
		{ seconds: 0, expected: "0" },
	])("$seconds seconds is $expected hours", ({ seconds, expected }) => {
		expect(recordingHoursUsedLabel(seconds)).toBe(expected);
	});
});

describe("recordingHoursLimitLabel", () => {
	it("shows the monthly recording limit in hours", () => {
		expect(recordingHoursLimitLabel(90000)).toBe("25");
	});
});

describe("nextRenewalIso", () => {
	it("is the instant right after the period end", () => {
		expect(nextRenewalIso("2026-12-31T14:59:59.999Z")).toBe(
			"2026-12-31T15:00:00.000Z",
		);
	});
});

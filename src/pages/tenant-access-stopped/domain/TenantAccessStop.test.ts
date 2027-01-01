import { describe, expect, it } from "vitest";
import type { BillingContract } from "../../settings-billing/domain/BillingView";
import { tenantAccessStopKindOf } from "./TenantAccessStop";

const withStatus = (status: BillingContract["status"]): BillingContract => ({
	status,
	planId: "plan-standard",
	currentPeriodStartIso: null,
	currentPeriodEndIso: null,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	usage: { recordingSeconds: 0, questionCount: 0 },
	limit: { recordingMinutes: 1500, questionCount: 100 },
	monthlyAmountIncludingTaxYen: 1100,
	monthlyAmountExcludingTaxYen: 1000,
});

describe("tenantAccessStopKindOf", () => {
	it.each([
		{ contract: null, expected: null },
		{ contract: withStatus("active"), expected: null },
		{ contract: withStatus("cancelScheduled"), expected: null },
		{ contract: withStatus("paymentFailed"), expected: "paymentFailed" },
		{ contract: withStatus("awaitingPayment"), expected: "paymentFailed" },
		{ contract: withStatus("ended"), expected: "ended" },
	])("contract $contract.status gives $expected", ({ contract, expected }) => {
		expect(tenantAccessStopKindOf(contract)).toBe(expected);
	});
});

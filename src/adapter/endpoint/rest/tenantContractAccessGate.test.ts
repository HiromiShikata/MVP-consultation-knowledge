import { describe, expect, it } from "vitest";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import {
	type TenantContractRouteKind,
	tenantContractAccessDenial,
} from "./tenantContractAccessGate";

const contractWith = (
	status: TenantContract["status"],
	deletionScheduledAtIso: string | null = null,
): TenantContract => ({
	tenantId: "t1",
	planId: "p1",
	status,
	currentPeriodStartIso: null,
	currentPeriodEndIso: null,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
});

const nowIso = "2027-01-01T00:00:00.000Z";

describe("tenantContractAccessDenial", () => {
	it.each<{
		name: string;
		contract: TenantContract | null;
		routeKind: TenantContractRouteKind;
		denied: boolean;
	}>([
		{
			name: "no contract row keeps product access",
			contract: null,
			routeKind: "product",
			denied: false,
		},
		{
			name: "no contract row keeps export access",
			contract: null,
			routeKind: "billingOrExport",
			denied: false,
		},
		{
			name: "active allows product",
			contract: contractWith("active"),
			routeKind: "product",
			denied: false,
		},
		{
			name: "cancelScheduled allows product",
			contract: contractWith("cancelScheduled"),
			routeKind: "product",
			denied: false,
		},
		{
			name: "awaitingPayment denies product",
			contract: contractWith("awaitingPayment"),
			routeKind: "product",
			denied: true,
		},
		{
			name: "awaitingPayment allows billing",
			contract: contractWith("awaitingPayment"),
			routeKind: "billingOrExport",
			denied: false,
		},
		{
			name: "paymentFailed denies product",
			contract: contractWith("paymentFailed"),
			routeKind: "product",
			denied: true,
		},
		{
			name: "paymentFailed allows export",
			contract: contractWith("paymentFailed"),
			routeKind: "billingOrExport",
			denied: false,
		},
		{
			name: "ended denies product",
			contract: contractWith("ended", "2027-04-01T00:00:00.000Z"),
			routeKind: "product",
			denied: true,
		},
		{
			name: "ended allows export before deletion",
			contract: contractWith("ended", "2027-04-01T00:00:00.000Z"),
			routeKind: "billingOrExport",
			denied: false,
		},
		{
			name: "ended denies export after deletion",
			contract: contractWith("ended", "2026-12-01T00:00:00.000Z"),
			routeKind: "billingOrExport",
			denied: true,
		},
	])("$name", ({ contract, routeKind, denied }) => {
		const result = tenantContractAccessDenial({ contract, routeKind, nowIso });
		expect(result === null).toBe(!denied);
		if (denied)
			expect(result).toEqual({ status: 403, code: "contractNotActive" });
	});
});

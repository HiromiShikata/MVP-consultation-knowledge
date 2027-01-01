import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { PaidPlan as Plan } from "../../config/paidSignUpConfig";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import { TenantContractStart } from "../../../domain/usecase/TenantContractStart";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantMonthlyUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { createBillingRoutes } from "./billingRoutes";

const nowIso = "2026-01-20T00:00:00.000Z";

const plans: Plan[] = [
	{
		id: "standard",
		monthlyAmountExcludingTaxYen: 1000,
		monthlyAmountIncludingTaxYen: 1100,
		monthlyRecordingMinutes: 1800,
		monthlyQuestionCount: 100,
		billingPeriod: "monthly",
		stripePriceId: "price_standard",
		stripeTaxRateId: "txr_test",
	},
];

const authed = (tenantId: string): RequestInit => ({
	headers: {
		"x-tenant": tenantId,
		"x-user": `user-of-${tenantId}`,
	},
});

describe("GET /billing before payment", () => {
	it("responds successfully and shows the pending-payment status when the contract is read after sign-up and before any payment", async () => {
		const contractRepository = new InMemoryTenantContractRepository([]);
		await TenantContractStart({ contracts: contractRepository }, "tenant-a");
		const app = new Hono();
		app.route(
			"/",
			createBillingRoutes(
				{
					contracts: contractRepository,
					checkouts: new InMemoryTenantCheckoutSessionRepository(),
					payments: new InMemoryTenantPaymentRepository(),
					monthlyUsages: new InMemoryTenantMonthlyUsageRepository(),
					plans,
					stripe: {} as StripeGateway,
					clock: { nowIso: () => nowIso },
					newId: () => "id-1",
					userHasAgreedCurrentTerms: async () => true,
					requirePermission: async () => true,
					appBaseUrl: "https://example.test",
				},
				{
					requireAuth: async (context: {
						req: { header(name: string): string | undefined };
					}) => {
						const tenantId = context.req.header("x-tenant") ?? "";
						return {
							tenant: { id: tenantId, slug: "acme" },
							user: { id: context.req.header("x-user") ?? "" },
						};
					},
				} as never,
			),
		);

		const response = await app.request("/billing", authed("tenant-a"));

		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			contract: { status: "awaitingPayment" },
		});
	});
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { D1TenantContractRepository } from "../../repository/d1/D1TenantContractRepository";
import { createKnowledgeApp, type AppDeps } from "./createKnowledgeApp";
import {
	createConsultationAppHarness,
	ids,
	sessionTokens,
} from "./consultationAppHarness";
import type { KnowledgeExtraDeps } from "./featureDeps";
import { makeApp, ownerUser, password } from "./testApp";

const login = async (app: ReturnType<typeof makeApp>) => {
	const response = await app.request("/api/login", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email: ownerUser.email, password }),
	});
	expect(response.status).toBe(200);
	return "knowledge_session=session-token";
};

describe("paid sign-up flag off", () => {
	it("reports both flags false from the public auth config", async () => {
		const app = makeApp();
		const response = await app.request("/api/auth/config");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			paidSignUpEnabled: false,
			passwordResetEnabled: false,
		});
	});

	it("keeps sign-in working", async () => {
		const app = makeApp();
		const cookie = await login(app);
		const organizations = await app.request("/api/organizations", {
			headers: { cookie },
		});
		expect(organizations.status).toBe(200);
	});

	it("keeps the consultation list working", async () => {
		const harness = createConsultationAppHarness();
		await harness.seed();
		const list = await harness.request("/consultations", {
			token: sessionTokens.aoki,
		});
		expect(list.status).toBe(200);
	});

	it("keeps the consultation list at 200 when a contract row is payment failed, because the contract gate is not registered", async () => {
		const harness = createConsultationAppHarness();
		harness.sqlite.exec(
			readFileSync(
				fileURLToPath(
					new URL(
						"../../../../migrations/0013_tenant_contracts_and_payments.sql",
						import.meta.url,
					),
				),
				"utf8",
			),
		);
		await harness.seed();
		const contracts = new D1TenantContractRepository(harness.db);
		await contracts.save({
			tenantId: ids.tenant,
			planId: "standard",
			status: "paymentFailed",
			currentPeriodStartIso: null,
			currentPeriodEndIso: null,
			cancelRequestedAtIso: null,
			deletionScheduledAtIso: null,
			stripeCustomerId: null,
			stripeSubscriptionId: null,
			lastStripeEventAtIso: null,
		});
		const app = createKnowledgeApp(
			{ ...harness.deps, consultationRepositories: {} } as unknown as AppDeps,
			{ contracts } as unknown as KnowledgeExtraDeps,
		);

		const list = await app.request("/api/consultations", {
			headers: { cookie: `knowledge_session=${sessionTokens.aoki}` },
		});
		expect(list.status).toBe(200);
	});

	it.each([
		["GET", "/api/plan"],
		["POST", "/api/sign-up/email"],
		["POST", "/api/sign-up/email/verify"],
		["POST", "/api/sign-up/tenant"],
		["GET", "/api/terms/current"],
		["GET", "/api/billing"],
		["POST", "/api/billing/checkout"],
		["POST", "/api/billing/cancel"],
		["POST", "/api/stripe/webhook"],
		["GET", "/api/sso/sample-kintai/start"],
		["POST", "/api/sso/saml/acs"],
		["GET", "/api/tenant/identity-provider"],
		["GET", "/api/tenant/usage"],
		["GET", "/api/tenant/data-exports"],
	])("answers %s %s with 404", async (method, path) => {
		const app = makeApp();
		const response = await app.request(path, { method });
		expect(response.status).toBe(404);
	});
});

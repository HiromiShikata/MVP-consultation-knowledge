import { describe, expect, it } from "vitest";
import {
	createConsultationAppHarness,
	sessionTokens,
} from "./consultationAppHarness";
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

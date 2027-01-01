import { describe, expect, it } from "vitest";
import type { RateLimitBinding } from "./loginRateLimit";
import { makeApp, ownerUser, password } from "./testApp";

const clientIp = "203.0.113.10";

const bindingWith = (
	allowed: boolean,
	keys: string[] = [],
): RateLimitBinding => ({
	limit: async ({ key }) => {
		keys.push(key);
		return { success: allowed };
	},
});

const loginRequest = (email: string, loginPassword: string) =>
	new Request("http://localhost/api/login", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"cf-connecting-ip": clientIp,
		},
		body: JSON.stringify({ email, password: loginPassword }),
	});

describe("POST /api/login rate limiting", () => {
	it.each([
		{
			name: "the IP limit exceeded returns 429 even for a correct password",
			ipAllowed: false,
			ipUserAllowed: true,
			status: 429,
			errorCode: "tooManyLoginAttempts",
		},
		{
			name: "the IP and user limit exceeded returns 429 even for a correct password",
			ipAllowed: true,
			ipUserAllowed: false,
			status: 429,
			errorCode: "tooManyLoginAttempts",
		},
		{
			name: "both limits inside the bound lets a correct password log in",
			ipAllowed: true,
			ipUserAllowed: true,
			status: 200,
			errorCode: null,
		},
	])("$name", async ({ ipAllowed, ipUserAllowed, status, errorCode }) => {
		const app = makeApp({
			loginRateLimits: {
				loginIp: bindingWith(ipAllowed),
				loginIpUser: bindingWith(ipUserAllowed),
			},
		});
		const response = await app.request(loginRequest(ownerUser.email, password));
		expect(response.status).toBe(status);
		if (errorCode === null) {
			expect(
				response.headers.get("set-cookie")?.startsWith("knowledge_session="),
			).toBe(true);
		} else {
			expect(response.headers.get("set-cookie")).toBeNull();
			expect(await response.json()).toEqual({ error: { code: errorCode } });
		}
	});

	it("checks the limits with the client IP and the entered email", async () => {
		const ipKeys: string[] = [];
		const ipUserKeys: string[] = [];
		const app = makeApp({
			loginRateLimits: {
				loginIp: bindingWith(true, ipKeys),
				loginIpUser: bindingWith(true, ipUserKeys),
			},
		});
		await app.request(loginRequest(ownerUser.email, password));
		expect(ipKeys).toEqual([clientIp]);
		expect(ipUserKeys).toEqual([JSON.stringify([clientIp, ownerUser.email])]);
	});

	it("returns 503 and no cookie when a limit binding is missing outside local development", async () => {
		const app = makeApp({
			loginRateLimits: { disabledForLocalDevelopment: false },
		});
		const response = await app.request(loginRequest(ownerUser.email, password));
		expect(response.status).toBe(503);
		expect(response.headers.get("set-cookie")).toBeNull();
		expect(await response.json()).toEqual({
			error: { code: "loginRateLimitUnavailable" },
		});
	});
});

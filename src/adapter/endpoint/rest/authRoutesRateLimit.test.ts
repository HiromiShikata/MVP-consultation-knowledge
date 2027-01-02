import { describe, expect, it, vi } from "vitest";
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

const loginRequestWithoutClientAddress = (
	email: string,
	loginPassword: string,
) =>
	new Request("http://localhost/api/login", {
		method: "POST",
		headers: { "content-type": "application/json" },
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

	it.each([
		{
			name: "an existing email logs its user and tenant IDs",
			email: ownerUser.email,
			userId: ownerUser.id,
			tenantId: "tenant-sample-kintai",
		},
		{
			name: "an unknown email logs null user and tenant IDs",
			email: "ghost@example.com",
			userId: null,
			tenantId: null,
		},
	])(
		"a missing binding outside local development logs an unavailable login for $name",
		async ({ email, userId, tenantId }) => {
			const app = makeApp({
				loginRateLimits: { disabledForLocalDevelopment: false },
			});
			const lines: string[] = [];
			const spy = vi
				.spyOn(console, "log")
				.mockImplementation((...args: unknown[]) => {
					lines.push(args.map(String).join(" "));
				});
			let response: Response;
			try {
				response = await app.request(loginRequest(email, password));
			} finally {
				spy.mockRestore();
			}
			expect(response.status).toBe(503);
			expect(response.headers.get("set-cookie")).toBeNull();
			expect(await response.json()).toEqual({
				error: { code: "loginRateLimitUnavailable" },
			});
			expect(lines).toHaveLength(1);
			expect(JSON.parse(lines[0])).toEqual({
				at: "2026-12-28T00:00:00.000Z",
				event: "loginUnavailable",
				clientAddress: clientIp,
				userId,
				tenantId,
				reason: "loginRateLimitUnavailable",
			});
		},
	);

	it("propagates a non-missing rate-limit binding error without a cookie", async () => {
		const app = makeApp({
			loginRateLimits: {
				loginIp: {
					limit: async () => {
						throw new Error("rate limit backend failed");
					},
				},
				loginIpUser: bindingWith(true),
			},
		});
		const response = await app.request(loginRequest(ownerUser.email, password));
		expect(response.status).toBe(500);
		expect(response.headers.get("set-cookie")).toBeNull();
	});

	it.each([
		{
			name: "an existing email",
			email: ownerUser.email,
			userId: ownerUser.id,
			tenantId: "tenant-sample-kintai",
		},
		{
			name: "an unknown email",
			email: "ghost@example.com",
			userId: null,
			tenantId: null,
		},
	])(
		"a missing client address refuses $name without calling rate limits",
		async ({ email, userId, tenantId }) => {
			let ipCalls = 0;
			let ipUserCalls = 0;
			const app = makeApp({
				loginRateLimits: {
					loginIp: {
						limit: async () => {
							ipCalls += 1;
							return { success: true };
						},
					},
					loginIpUser: {
						limit: async () => {
							ipUserCalls += 1;
							return { success: true };
						},
					},
				},
			});
			const lines: string[] = [];
			const spy = vi
				.spyOn(console, "log")
				.mockImplementation((...args: unknown[]) => {
					lines.push(args.map(String).join(" "));
				});
			let response: Response;
			try {
				response = await app.request(
					loginRequestWithoutClientAddress(email, password),
				);
			} finally {
				spy.mockRestore();
			}
			expect(response.status).toBe(503);
			expect(response.headers.get("set-cookie")).toBeNull();
			expect(await response.json()).toEqual({
				error: { code: "loginClientAddressUnavailable" },
			});
			expect(ipCalls).toBe(0);
			expect(ipUserCalls).toBe(0);
			expect(lines).toHaveLength(1);
			expect(JSON.parse(lines[0])).toEqual({
				at: "2026-12-28T00:00:00.000Z",
				event: "loginUnavailable",
				clientAddress: null,
				userId,
				tenantId,
				reason: "clientAddressUnavailable",
			});
		},
	);
});

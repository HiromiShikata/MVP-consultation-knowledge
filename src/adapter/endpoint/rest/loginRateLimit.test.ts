import { describe, expect, it } from "vitest";
import {
	RateLimitUnavailableError,
	allowLoginAttempt,
	type LoginRateLimits,
	type RateLimitBinding,
} from "./loginRateLimit";

const fakeBinding = (
	allowed: boolean,
	calls: string[],
): RateLimitBinding => ({
	limit: async ({ key }) => {
		calls.push(key);
		return { success: allowed };
	},
});

describe("allowLoginAttempt", () => {
	it.each([
		{
			name: "local development without bindings is allowed",
			limits: { disabledForLocalDevelopment: true } as LoginRateLimits,
			ipAllowed: true,
			ipUserAllowed: true,
			expected: true,
		},
		{
			name: "both bindings allowing the attempt is allowed",
			limits: undefined as LoginRateLimits | undefined,
			ipAllowed: true,
			ipUserAllowed: true,
			expected: true,
		},
		{
			name: "the IP binding refusing the attempt is refused",
			limits: undefined as LoginRateLimits | undefined,
			ipAllowed: false,
			ipUserAllowed: true,
			expected: false,
		},
		{
			name: "the IP and user binding refusing the attempt is refused",
			limits: undefined as LoginRateLimits | undefined,
			ipAllowed: true,
			ipUserAllowed: false,
			expected: false,
		},
	])("$name", async ({ limits, ipAllowed, ipUserAllowed, expected }) => {
		const calls: string[] = [];
		const resolved: LoginRateLimits | undefined =
			limits ??
			({
				loginIp: fakeBinding(ipAllowed, calls),
				loginIpUser: fakeBinding(ipUserAllowed, calls),
			} as LoginRateLimits);
		const result = await allowLoginAttempt(
			resolved,
			"203.0.113.10",
			"owner@example.com",
		);
		expect(result).toBe(expected);
	});

	it("keys the IP binding by the address and the IP-user binding by the address and the email", async () => {
		const ipCalls: string[] = [];
		const ipUserCalls: string[] = [];
		await allowLoginAttempt(
			{
				loginIp: fakeBinding(true, ipCalls),
				loginIpUser: fakeBinding(true, ipUserCalls),
			},
			"203.0.113.10",
			"owner@example.com",
		);
		expect(ipCalls).toEqual(["203.0.113.10"]);
		expect(ipUserCalls).toEqual([
			JSON.stringify(["203.0.113.10", "owner@example.com"]),
		]);
	});

	it("throws RateLimitUnavailableError when a binding is missing outside local development", async () => {
		await expect(
			allowLoginAttempt(undefined, "203.0.113.10", "owner@example.com"),
		).rejects.toBeInstanceOf(RateLimitUnavailableError);
	});
});

import { describe, expect, it } from "vitest";
import {
	formatLoginAttemptLog,
	type LoginAttemptLogEntry,
} from "./loginAttemptLog";

const at = "2026-12-28T00:00:00.000Z";

describe("formatLoginAttemptLog", () => {
	it.each([
		{
			name: "a failed login of an existing user carries the user and tenant IDs",
			entry: {
				at,
				event: "loginFailed",
				clientAddress: "203.0.113.10",
				userId: "user-owner",
				tenantId: "tenant-sample-kintai",
				reason: "invalidCredentials",
			} satisfies LoginAttemptLogEntry,
			expected: {
				at,
				event: "loginFailed",
				clientAddress: "203.0.113.10",
				userId: "user-owner",
				tenantId: "tenant-sample-kintai",
				reason: "invalidCredentials",
			},
		},
		{
			name: "a failed login of an unknown user carries null user and tenant IDs",
			entry: {
				at,
				event: "loginFailed",
				clientAddress: "203.0.113.10",
				userId: null,
				tenantId: null,
				reason: "invalidCredentials",
			} satisfies LoginAttemptLogEntry,
			expected: {
				at,
				event: "loginFailed",
				clientAddress: "203.0.113.10",
				userId: null,
				tenantId: null,
				reason: "invalidCredentials",
			},
		},
		{
			name: "a refused attempt by the rate limit is logged as loginRateLimited",
			entry: {
				at,
				event: "loginRateLimited",
				clientAddress: "198.51.100.7",
				userId: null,
				tenantId: null,
				reason: "tooManyLoginAttempts",
			} satisfies LoginAttemptLogEntry,
			expected: {
				at,
				event: "loginRateLimited",
				clientAddress: "198.51.100.7",
				userId: null,
				tenantId: null,
				reason: "tooManyLoginAttempts",
			},
		},
	])("$name", ({ entry, expected }) => {
		const line = formatLoginAttemptLog(entry);
		expect(line.includes("\n")).toBe(false);
		expect(JSON.parse(line)).toEqual(expected);
	});
});

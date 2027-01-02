import { beforeAll, describe, expect, it, vi } from "vitest";
import type { RateLimitBinding } from "./loginRateLimit";
import { makeApp, ownerUser, password, tenant } from "./testApp";

const clientIp = "203.0.113.10";
const wrongPassword = "not-the-password";
const unknownEmail = "ghost@example.com";
const loggedAt = "2026-12-28T00:00:00.000Z";

const bindingWith = (allowed: boolean): RateLimitBinding => ({
	limit: async () => ({ success: allowed }),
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

const loginAndCaptureLogs = async (
	app: ReturnType<typeof makeApp>,
	email: string,
	loginPassword: string,
) => {
	const lines: string[] = [];
	const spy = vi
		.spyOn(console, "log")
		.mockImplementation((...args: unknown[]) => {
			lines.push(args.map(String).join(" "));
		});
	let status: number;
	try {
		status = (await app.request(loginRequest(email, loginPassword))).status;
	} finally {
		spy.mockRestore();
	}
	return { status, lines };
};

describe("POST /api/login failure logging", () => {
	beforeAll(async () => {
		const app = makeApp({
			loginRateLimits: {
				loginIp: bindingWith(true),
				loginIpUser: bindingWith(true),
			},
		});
		await app.request(loginRequest(ownerUser.email, wrongPassword));
	}, 30000);

	it.each([
		{
			name: "a wrong password for an existing user logs one loginFailed line with the user and tenant IDs",
			email: ownerUser.email,
			loginPassword: wrongPassword,
			loginIp: bindingWith(true),
			loginIpUser: bindingWith(true),
			expected: {
				at: loggedAt,
				event: "loginFailed",
				clientAddress: clientIp,
				userId: ownerUser.id,
				tenantId: tenant.id,
				reason: "invalidCredentials",
			},
		},
		{
			name: "a wrong password for an unknown email logs null user and tenant IDs",
			email: unknownEmail,
			loginPassword: wrongPassword,
			loginIp: bindingWith(true),
			loginIpUser: bindingWith(true),
			expected: {
				at: loggedAt,
				event: "loginFailed",
				clientAddress: clientIp,
				userId: null,
				tenantId: null,
				reason: "invalidCredentials",
			},
		},
		{
			name: "the IP limit exceeded logs one loginRateLimited line for the existing user",
			email: ownerUser.email,
			loginPassword: password,
			loginIp: bindingWith(false),
			loginIpUser: bindingWith(true),
			expected: {
				at: loggedAt,
				event: "loginRateLimited",
				clientAddress: clientIp,
				userId: ownerUser.id,
				tenantId: tenant.id,
				reason: "tooManyLoginAttempts",
			},
		},
		{
			name: "the IP and user limit exceeded for an unknown email logs null user and tenant IDs",
			email: unknownEmail,
			loginPassword: password,
			loginIp: bindingWith(true),
			loginIpUser: bindingWith(false),
			expected: {
				at: loggedAt,
				event: "loginRateLimited",
				clientAddress: clientIp,
				userId: null,
				tenantId: null,
				reason: "tooManyLoginAttempts",
			},
		},
	])(
		"$name",
		async ({ email, loginPassword, loginIp, loginIpUser, expected }) => {
			const app = makeApp({
				loginRateLimits: { loginIp, loginIpUser },
			});
			const { lines } = await loginAndCaptureLogs(app, email, loginPassword);
			expect(lines).toHaveLength(1);
			expect(JSON.parse(lines[0])).toEqual(expected);
		},
	);

	it.each([
		{
			name: "a wrong password with a duplicate email logs null user and tenant IDs",
			email: ownerUser.email,
			users: [ownerUser, { ...ownerUser, id: "user-owner-duplicate" }],
			expected: {
				at: loggedAt,
				event: "loginFailed",
				clientAddress: clientIp,
				userId: null,
				tenantId: null,
				reason: "invalidCredentials",
			},
		},
	])("$name", async ({ email, users, expected }) => {
		const app = makeApp({
			users,
			loginRateLimits: {
				loginIp: bindingWith(true),
				loginIpUser: bindingWith(true),
			},
		});
		const { lines } = await loginAndCaptureLogs(app, email, wrongPassword);
		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0])).toEqual(expected);
	});

	it("logs nothing for a correct password inside the limits", async () => {
		const app = makeApp({
			loginRateLimits: {
				loginIp: bindingWith(true),
				loginIpUser: bindingWith(true),
			},
		});
		const { status, lines } = await loginAndCaptureLogs(
			app,
			ownerUser.email,
			password,
		);
		expect(status).toBe(200);
		expect(lines).toEqual([]);
	});

	it("never writes the entered password or an unknown user's entered email to the log", async () => {
		const app = makeApp({
			loginRateLimits: {
				loginIp: bindingWith(true),
				loginIpUser: bindingWith(true),
			},
		});
		const unknown = await loginAndCaptureLogs(app, unknownEmail, wrongPassword);
		const known = await loginAndCaptureLogs(
			app,
			ownerUser.email,
			wrongPassword,
		);
		const output = [...unknown.lines, ...known.lines].join("\n");
		expect(unknown.lines).toHaveLength(1);
		expect(known.lines).toHaveLength(1);
		expect(output).not.toContain(wrongPassword);
		expect(output).not.toContain(unknownEmail);
		expect(output).not.toContain(password);
	});
});

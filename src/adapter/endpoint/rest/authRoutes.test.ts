import { describe, expect, it } from "vitest";
import { makeApp, ownerUser, password } from "./testApp";

const loginRequest = (body: Record<string, string>) =>
	new Request("http://localhost/api/login", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"cf-connecting-ip": "203.0.113.10",
		},
		body: JSON.stringify(body),
	});

describe("POST /api/login existing behaviour", () => {
	it.each([
		{
			name: "a correct password returns 200 and sets the session cookie",
			body: { email: ownerUser.email, password },
			status: 200,
			cookiePrefix: "knowledge_session=session-token",
			errorCode: null,
		},
		{
			name: "a wrong password returns 401 invalidCredentials and no cookie",
			body: { email: ownerUser.email, password: "wrong-password" },
			status: 401,
			cookiePrefix: null,
			errorCode: "invalidCredentials",
		},
		{
			name: "an unknown email returns 401 invalidCredentials and no cookie",
			body: { email: "nobody@example.com", password },
			status: 401,
			cookiePrefix: null,
			errorCode: "invalidCredentials",
		},
	])("$name", async ({ body, status, cookiePrefix, errorCode }) => {
		const app = makeApp();
		const response = await app.request(loginRequest(body));
		expect(response.status).toBe(status);
		const cookie = response.headers.get("set-cookie");
		if (cookiePrefix === null) {
			expect(cookie).toBeNull();
		} else {
			expect(cookie?.startsWith(cookiePrefix)).toBe(true);
		}
		if (errorCode === null) {
			expect(await response.json()).toEqual({ ok: true });
		} else {
			expect(await response.json()).toEqual({ error: { code: errorCode } });
		}
	});
});

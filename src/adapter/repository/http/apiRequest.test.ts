import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, errorCodeOf } from "./apiRequest";
import { CONTRACT_NOT_ACTIVE_EVENT } from "./contractNotActive";

afterEach(() => {
	vi.unstubAllGlobals();
});

const stubFetch = (response: Response) => {
	const fetchMock = vi.fn().mockResolvedValue(response);
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
};

describe("errorCodeOf", () => {
	it.each([
		{
			name: "error code",
			body: { error: { code: "invalidCredentials" } },
			code: "invalidCredentials",
		},
		{ name: "missing error", body: { ok: true }, code: null },
		{ name: "non-string code", body: { error: { code: 1 } }, code: null },
		{ name: "null body", body: null, code: null },
	])("reads the code from $name", ({ body, code }) => {
		expect(errorCodeOf(body)).toBe(code);
	});
});

describe("apiRequest", () => {
	it("prefixes the path with /api and sends the cookie for the same origin", async () => {
		const fetchMock = stubFetch(Response.json({ id: "u1" }));
		await expect(apiRequest<{ id: string }>("/me")).resolves.toEqual({
			id: "u1",
		});
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/me",
			expect.objectContaining({ credentials: "same-origin" }),
		);
	});

	it("returns undefined for a 204 response", async () => {
		stubFetch(new Response(null, { status: 204 }));
		await expect(
			apiRequest("/logout", { method: "POST" }),
		).resolves.toBeUndefined();
	});

	it("throws an ApiError carrying the status, code and body on failure", async () => {
		const body = { error: { code: "tenantStopped" } };
		stubFetch(Response.json(body, { status: 403 }));
		const failure = await apiRequest("/login", { method: "POST" }).catch(
			(error: unknown) => error,
		);
		expect(failure).toBeInstanceOf(ApiError);
		expect(failure).toMatchObject({ status: 403, code: "tenantStopped", body });
	});

	it("announces the contract stop when the API refuses a contract as not active", async () => {
		const target = new EventTarget();
		vi.stubGlobal("window", target);
		const announced = vi.fn();
		target.addEventListener(CONTRACT_NOT_ACTIVE_EVENT, announced);
		stubFetch(
			Response.json({ error: { code: "contractNotActive" } }, { status: 403 }),
		);
		const failure = await apiRequest("/login", { method: "POST" }).catch(
			(error: unknown) => error,
		);
		expect(failure).toMatchObject({ status: 403, code: "contractNotActive" });
		expect(announced).toHaveBeenCalledTimes(1);
	});

	it("does not announce a contract stop for other refusals", async () => {
		const target = new EventTarget();
		vi.stubGlobal("window", target);
		const announced = vi.fn();
		target.addEventListener(CONTRACT_NOT_ACTIVE_EVENT, announced);
		stubFetch(
			Response.json({ error: { code: "tenantStopped" } }, { status: 403 }),
		);
		await apiRequest("/me").catch(() => undefined);
		expect(announced).not.toHaveBeenCalled();
	});

	it("keeps a non-JSON failure body as null", async () => {
		stubFetch(new Response("gateway", { status: 502 }));
		const failure = await apiRequest("/me").catch((error: unknown) => error);
		expect(failure).toMatchObject({ status: 502, code: null, body: null });
	});
});

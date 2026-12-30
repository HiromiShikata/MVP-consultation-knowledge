import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import InvitationAcceptPage from "./index";

const invitation = { name: "招待者", email: "a@example.com", tenantName: "社" };

const jsonResponse = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const cases: {
	name: string;
	respond: () => Promise<Response>;
	expected: string;
}[] = [
	{
		name: "a 404 response says the invitation is invalid",
		respond: async () => jsonResponse(404, { error: { code: "notFound" } }),
		expected: "この招待は無効か、期限が切れています",
	},
	{
		name: "a 410 response says the invitation is invalid",
		respond: async () => jsonResponse(410, { error: { code: "expired" } }),
		expected: "この招待は無効か、期限が切れています",
	},
	{
		name: "a 500 response says the invitation could not be loaded",
		respond: async () => jsonResponse(500, { error: { code: "internal" } }),
		expected: "招待を読み込めませんでした",
	},
	{
		name: "a dropped connection says the invitation could not be loaded",
		respond: () => Promise.reject(new TypeError("Failed to fetch")),
		expected: "招待を読み込めませんでした",
	},
];

describe("InvitationAcceptPage when the invitation cannot be read", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each(cases)("$name", async ({ respond, expected }) => {
		vi.stubGlobal("fetch", vi.fn(respond));
		render(<InvitationAcceptPage token="t-1" />);
		expect(await screen.findByText(expected)).toBeInTheDocument();
		const isInvalidCase = expected.startsWith("この招待は無効");
		expect(
			screen.queryByText("この招待は無効か、期限が切れています") !== null,
		).toBe(isInvalidCase);
		expect(screen.queryByRole("button", { name: "再試行" }) !== null).toBe(
			!isInvalidCase,
		);
	});

	it("shows the invitation form when the invitation is read", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => jsonResponse(200, invitation)),
		);
		render(<InvitationAcceptPage token="t-1" />);
		expect(await screen.findByText(/招待者/)).toBeInTheDocument();
	});
});

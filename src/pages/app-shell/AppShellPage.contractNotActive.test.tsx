import { act, configure, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "../../domain/entity/Permission";
import AppShellPage from "./AppShellPage";
import { CONTRACT_NOT_ACTIVE_EVENT } from "../../adapter/repository/http/contractNotActive";
import { SESSION_CHANGED_EVENT } from "./domain/sessionChanged";

configure({ asyncUtilTimeout: 10000 });

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" },
	});

const sessionWith = (permissions: PermissionKey[]) => ({
	id: "user-1",
	name: "志方",
	email: "owner@example.test",
	tenantId: "tenant-1",
	tenantName: "カクユウ",
	tenantSlug: "kakuu",
	isSuperAdmin: false,
	permissions,
});

// Every request other than the session is refused, so the page under test renders only the shell and its state.
function stubSession(permissions: PermissionKey[]) {
	const fetchMock = vi.fn((input: RequestInfo | URL) => {
		if (String(input) === "/api/me")
			return Promise.resolve(json(sessionWith(permissions)));
		return Promise.reject(new Error(`unexpected request ${String(input)}`));
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

const homeRoute = { screen: "home" as const, tenantSlug: "kakuu" };

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("AppShellPage when the product API refuses the contract", () => {
	it("links a contract manager to the billing screen once the refusal event arrives", async () => {
		stubSession(["manageContract"]);
		render(<AppShellPage route={homeRoute} />);
		expect(await screen.findByText("カクユウ")).toBeInTheDocument();
		expect(screen.queryByText("契約が有効ではありません")).toBeNull();

		act(() => {
			window.dispatchEvent(new Event(CONTRACT_NOT_ACTIVE_EVENT));
		});
		expect(
			await screen.findByText("契約が有効ではありません"),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "契約と支払い" })).toHaveAttribute(
			"href",
			"/t/kakuu/settings/billing",
		);
	});

	it("asks a user without the contract permission to contact the Owner", async () => {
		stubSession([]);
		render(<AppShellPage route={homeRoute} />);
		await screen.findByText("カクユウ");
		act(() => {
			window.dispatchEvent(new Event(CONTRACT_NOT_ACTIVE_EVENT));
		});
		expect(
			await screen.findByText("契約が有効ではありません"),
		).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "契約と支払い" })).toBeNull();
		expect(screen.getByText(/Owner/)).toBeInTheDocument();
	});

	it("keeps the data export screen open while the contract is refused", async () => {
		stubSession(["exportTenantData"]);
		render(
			<AppShellPage
				route={{ screen: "settingsDataExport", tenantSlug: "kakuu" }}
			/>,
		);
		await screen.findByText("カクユウ");
		act(() => {
			window.dispatchEvent(new Event(CONTRACT_NOT_ACTIVE_EVENT));
		});
		expect(screen.queryByText("契約が有効ではありません")).toBeNull();
	});

	it("leaves the refusal notice after the session changed, for example after a payment return", async () => {
		const fetchMock = stubSession(["manageContract"]);
		render(<AppShellPage route={homeRoute} />);
		await screen.findByText("カクユウ");
		act(() => {
			window.dispatchEvent(new Event(CONTRACT_NOT_ACTIVE_EVENT));
		});
		await screen.findByText("契約が有効ではありません");

		act(() => {
			window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
		});
		expect(screen.queryByText("契約が有効ではありません")).toBeNull();
		expect(
			fetchMock.mock.calls.filter(([input]) => String(input) === "/api/me")
				.length,
		).toBeGreaterThanOrEqual(2);
	});
});

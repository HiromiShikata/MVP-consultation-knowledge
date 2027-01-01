import { configure, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthConfigProvider } from "./adapter/repository/AuthConfigProvider";
import { AppRouter } from "./index";

configure({ asyncUtilTimeout: 10000 });

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" },
	});

const session = {
	id: "user-1",
	name: "志方",
	email: "owner@example.test",
	tenantId: "tenant-1",
	tenantName: "カクユウ",
	tenantSlug: "kakuu",
	isSuperAdmin: false,
	permissions: ["manageContract", "exportTenantData", "manageIdentityProvider"],
};

// Answers the auth config and the session; every other request is refused so a page cannot load silently.
function stubApi(authConfig: Promise<Response> | Response) {
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL) => {
			const url = String(input);
			if (url === "/api/auth/config") return Promise.resolve(authConfig);
			if (url === "/api/me") return Promise.resolve(json(session));
			return Promise.reject(new Error(`unexpected request ${url}`));
		}),
	);
}

const flagsOn = {
	googleLogin: false,
	paidSignUpEnabled: true,
	passwordResetEnabled: false,
};
const flagsOff = {
	googleLogin: false,
	paidSignUpEnabled: false,
	passwordResetEnabled: false,
};

const renderAt = (path: string) => {
	window.history.replaceState({}, "", path);
	return render(
		<AuthConfigProvider>
			<AppRouter />
		</AuthConfigProvider>,
	);
};

afterEach(() => {
	vi.unstubAllGlobals();
	window.history.replaceState({}, "", "/");
});

describe("AppRouter before the auth config is loaded", () => {
	it("shows the loading text, not not-found, when a settings screen is opened directly", () => {
		stubApi(new Promise<Response>(() => undefined));
		renderAt("/t/kakuu/settings/billing");
		expect(screen.getByRole("status")).toHaveTextContent("読み込み中");
		expect(screen.queryByText("ページが見つかりません")).toBeNull();
	});
});

describe("AppRouter with a paid screen opened directly or reloaded", () => {
	it("shows the not-found screen when the paid flag is off", async () => {
		stubApi(json(flagsOff));
		renderAt("/t/kakuu/settings/billing");
		expect(
			(await screen.findAllByText("ページが見つかりません")).length,
		).toBeGreaterThan(0);
		expect(screen.queryByRole("link", { name: "契約と支払い" })).toBeNull();
	});

	it("shows the settings tabs for a contract manager after a reload with the paid flag on", async () => {
		stubApi(json(flagsOn));
		renderAt("/t/kakuu/settings/billing");
		expect(
			await screen.findByRole("link", { name: "契約と支払い" }),
		).toHaveAttribute("href", "/t/kakuu/settings/billing");
		expect(
			screen.getByRole("link", { name: "データの書き出し" }),
		).toHaveAttribute("href", "/t/kakuu/settings/data-export");
		expect(screen.getByRole("link", { name: "SSO" })).toHaveAttribute(
			"href",
			"/t/kakuu/settings/sso",
		);
		expect(screen.getByRole("link", { name: "利用状況" })).toHaveAttribute(
			"href",
			"/t/kakuu/settings/usage",
		);
	});

	it("hides the paid settings tabs when the paid flag is off, even on a reload of a paid screen", async () => {
		stubApi(json(flagsOff));
		renderAt("/t/kakuu/settings/data-export");
		await screen.findAllByText("ページが見つかりません");
		expect(screen.queryByRole("link", { name: "利用状況" })).toBeNull();
		expect(screen.queryByRole("link", { name: "SSO" })).toBeNull();
	});
});

describe("AppRouter on the password reset screen", () => {
	it("opens the password reset screen without a session when the reset flag is on", async () => {
		stubApi(json({ ...flagsOff, passwordResetEnabled: true }));
		renderAt("/password-reset");
		expect(
			(await screen.findAllByText("パスワードの再設定")).length,
		).toBeGreaterThan(0);
		expect(screen.queryByText("ページが見つかりません")).toBeNull();
	});

	it("shows the plain not-found text when only the paid flag is on", async () => {
		stubApi(json(flagsOn));
		renderAt("/password-reset");
		expect(
			await screen.findByText("ページが見つかりません"),
		).toBeInTheDocument();
		expect(screen.queryByText("パスワードの再設定")).toBeNull();
	});

	it("shows the loading text before the auth config is loaded", () => {
		stubApi(new Promise<Response>(() => undefined));
		renderAt("/password-reset");
		expect(screen.getByRole("status")).toHaveTextContent("読み込み中");
		expect(screen.queryByText("ページが見つかりません")).toBeNull();
	});
});

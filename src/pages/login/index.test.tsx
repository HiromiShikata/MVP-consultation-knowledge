import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "../../adapter/repository/http/apiRequest";
import {
	AuthConfigContext,
	type AuthConfig,
} from "../../components/ui/paidSignUpFlag";
import LoginPage from "./index";

vi.mock("../../adapter/repository/http/apiRequest", async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import("../../adapter/repository/http/apiRequest")
		>();
	return { ...actual, apiRequest: vi.fn() };
});

const renderPage = (config: AuthConfig | null) =>
	render(
		<AuthConfigContext.Provider value={config}>
			<LoginPage />
		</AuthConfigContext.Provider>,
	);

const fillCredentials = () => {
	fireEvent.change(screen.getByLabelText("メールアドレス"), {
		target: { value: "owner@example.com" },
	});
	fireEvent.change(screen.getByLabelText("パスワード"), {
		target: { value: "example-password" },
	});
	fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
};

beforeEach(() => {
	vi.stubGlobal("location", { href: "/login", search: "" });
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.mocked(apiRequest).mockReset();
});

describe("login page without the auth config", () => {
	it.each([
		["while the config is loading", null],
		[
			"when the flags are off",
			{
				googleLogin: false,
				paidSignUpEnabled: false,
				passwordResetEnabled: false,
			},
		],
	])("shows only the plain login form %s", (_label, config) => {
		renderPage(config);
		expect(screen.getByRole("form", { name: "ログイン" })).toBeTruthy();
		expect(screen.queryByText("パスワードを忘れた方")).toBeNull();
		expect(screen.queryByText("新しく申し込む")).toBeNull();
		expect(screen.queryByRole("form", { name: "SSO でログイン" })).toBeNull();
	});
});

describe("login page with the auth config", () => {
	it("shows the password reset link only when password reset is enabled", () => {
		renderPage({
			googleLogin: false,
			paidSignUpEnabled: false,
			passwordResetEnabled: true,
		});
		expect(screen.getByText("パスワードを忘れた方").getAttribute("href")).toBe(
			"/password-reset",
		);
		expect(screen.queryByText("新しく申し込む")).toBeNull();
	});

	it("shows the sign-up link and the SSO form only when paid sign-up is enabled", () => {
		renderPage({
			googleLogin: false,
			paidSignUpEnabled: true,
			passwordResetEnabled: false,
		});
		expect(screen.getByText("新しく申し込む").getAttribute("href")).toBe(
			"/pricing",
		);
		expect(screen.queryByText("パスワードを忘れた方")).toBeNull();
		expect(screen.getByRole("form", { name: "SSO でログイン" })).toBeTruthy();
	});

	it("sends the company ID to the SSO start endpoint", () => {
		renderPage({
			googleLogin: false,
			paidSignUpEnabled: true,
			passwordResetEnabled: false,
		});
		fireEvent.change(screen.getByLabelText("会社の ID"), {
			target: { value: "kakuu-ws" },
		});
		fireEvent.click(screen.getByRole("button", { name: "SSO でログイン" }));
		expect(location.href).toBe("/api/sso/kakuu-ws/start");
	});
});

describe("two-factor login", () => {
	it("moves to the code form and finishes with the challenge token and the code", async () => {
		renderPage(null);
		vi.mocked(apiRequest).mockImplementation(async (path) => {
			if (path === "/login")
				return { ok: true, twoFactorRequired: true, challengeToken: "t" };
			if (path === "/login/two-factor") return { ok: true };
			if (path === "/me")
				return { tenantSlug: "kakuu-ws", isSuperAdmin: false, permissions: [] };
			throw new Error(`unexpected path: ${path}`);
		});
		fillCredentials();
		fireEvent.change(await screen.findByLabelText("認証コード"), {
			target: { value: "123456" },
		});
		fireEvent.click(screen.getByRole("button", { name: "確認してログイン" }));
		await waitFor(() => {
			expect(location.href).toBe("/t/kakuu-ws/home");
		});
		expect(apiRequest).toHaveBeenCalledWith(
			"/login/two-factor",
			expect.objectContaining({
				body: JSON.stringify({ challengeToken: "t", code: "123456" }),
			}),
		);
	});

	it("keeps the code form and shows the wrong-code message beside the input", async () => {
		renderPage(null);
		vi.mocked(apiRequest).mockImplementation(async (path) => {
			if (path === "/login")
				return { ok: true, twoFactorRequired: true, challengeToken: "t" };
			throw new ApiError(401, "invalidCredentials");
		});
		fillCredentials();
		fireEvent.change(await screen.findByLabelText("認証コード"), {
			target: { value: "000000" },
		});
		fireEvent.click(screen.getByRole("button", { name: "確認してログイン" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"認証コードが正しくないか、期限が切れています",
		);
		expect(screen.getByLabelText("認証コード")).toBeTruthy();
	});

	it("shows the lock message when the attempts are stopped", async () => {
		renderPage(null);
		vi.mocked(apiRequest).mockImplementation(async (path) => {
			if (path === "/login")
				return { ok: true, twoFactorRequired: true, challengeToken: "t" };
			throw new ApiError(429, "twoFactorLocked");
		});
		fillCredentials();
		fireEvent.change(await screen.findByLabelText("認証コード"), {
			target: { value: "000000" },
		});
		fireEvent.click(screen.getByRole("button", { name: "確認してログイン" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"続けて間違えたため、しばらく待ってからやり直してください",
		);
	});
});

describe("login page sign-up and SSO sections", () => {
	const follows = (from: Element, to: Element) =>
		(from.compareDocumentPosition(to) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

	it("puts the sign-up link under the はじめての方 heading and the SSO form under the SSO heading", () => {
		renderPage({
			googleLogin: false,
			paidSignUpEnabled: true,
			passwordResetEnabled: false,
		});
		const firstTimeHeading = screen.getByRole("heading", {
			name: "はじめての方",
		});
		const signUpLink = screen.getByRole("link", { name: "新しく申し込む" });
		const ssoHeading = screen.getByRole("heading", { name: "SSO でログイン" });
		const ssoForm = screen.getByRole("form", { name: "SSO でログイン" });
		expect(follows(firstTimeHeading, signUpLink)).toBe(true);
		expect(follows(signUpLink, ssoHeading)).toBe(true);
		expect(follows(ssoHeading, ssoForm)).toBe(true);
	});

	it.each([
		["while the config is loading", null],
		[
			"when paid sign-up is off",
			{
				googleLogin: false,
				paidSignUpEnabled: false,
				passwordResetEnabled: false,
			},
		],
	])(
		"shows no SSO heading, no はじめての方 heading and no sign-up link %s",
		(_label, config) => {
			renderPage(config);
			expect(
				screen.queryByRole("heading", { name: "SSO でログイン" }),
			).toBeNull();
			expect(
				screen.queryByRole("heading", { name: "はじめての方" }),
			).toBeNull();
			expect(screen.queryByRole("link", { name: "新しく申し込む" })).toBeNull();
		},
	);
});

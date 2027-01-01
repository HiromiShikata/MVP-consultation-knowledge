const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignUpPage } from "./index";

const respond = (status: number, body: unknown): Response =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const termsResponse = () =>
	respond(200, {
		versions: [
			{
				id: "scta-v1",
				kind: "specifiedCommercialTransactions",
				markdownBody: "",
				effectiveFromIso: "2026-02-01T00:00:00.000Z",
			},
			{
				id: "terms-v3",
				kind: "termsOfService",
				markdownBody: "",
				effectiveFromIso: "2026-04-01T00:00:00.000Z",
			},
			{
				id: "privacy-v2",
				kind: "privacyPolicy",
				markdownBody: "",
				effectiveFromIso: "2025-12-15T00:00:00.000Z",
			},
		],
	});

const planResponse = () =>
	respond(200, {
		plan: {
			id: "plan-standard-2026",
			monthlyAmountIncludingTaxYen: 41800,
			monthlyAmountExcludingTaxYen: 38000,
			monthlyRecordingMinutes: 1800,
			monthlyQuestionCount: 100,
		},
	});

beforeEach(() => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: string, init?: RequestInit) => {
			const key = `${init?.method ?? "GET"} ${input.replace(/^\/api/, "")}`;
			if (key === "GET /terms/current") return termsResponse();
			if (key === "GET /plan") return planResponse();
			if (key === "POST /sign-up/email")
				return respond(429, {
					error: { code: "rateLimited" },
					retryAt: new Date(Date.now() + 15 * 60_000).toISOString(),
				});
			throw new Error(`unexpected request ${key}`);
		}),
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("sign-up page when the API answers 429 to the mail request", () => {
	it("shows a Japanese message that tells the user to wait before trying again", async () => {
		render(<SignUpPage step="account" />);

		fireEvent.change(screen.getByLabelText("会社名"), {
			target: { value: "Sample Corp" },
		});
		fireEvent.change(screen.getByLabelText("URL"), {
			target: { value: "sample-corp" },
		});
		fireEvent.change(screen.getByLabelText("お名前"), {
			target: { value: "Taro Yamada" },
		});
		fireEvent.change(screen.getByLabelText("メールアドレス"), {
			target: { value: "buyer@example.com" },
		});
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "sample-password" },
		});
		fireEvent.click(screen.getByRole("button", { name: "確認メールを送信" }));

		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toMatch(/[\u3040-\u30ff\u4e00-\u9faf]/);
		expect(alert.textContent).toMatch(/\d{1,2}:\d{2}|\d+分/);
	}, 30000);
});

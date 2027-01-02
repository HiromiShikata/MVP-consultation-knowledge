import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "../../adapter/repository/http/apiRequest";
import PasswordResetPage from "./index";

vi.mock("../../adapter/repository/http/apiRequest", async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import("../../adapter/repository/http/apiRequest")
		>();
	return { ...actual, apiRequest: vi.fn() };
});

afterEach(() => {
	cleanup();
	vi.mocked(apiRequest).mockReset();
});

describe("password reset page when the API answers 429", () => {
	it("shows a Japanese message that tells the user to wait before trying again", async () => {
		vi.mocked(apiRequest).mockRejectedValue(
			new ApiError(429, null, { retryAt: "2027-01-01T00:15:00.000Z" }),
		);
		render(<PasswordResetPage />);

		fireEvent.change(screen.getByLabelText("メールアドレス"), {
			target: { value: "owner@example.com" },
		});
		fireEvent.click(screen.getByRole("button", { name: "再設定メールを送信" }));

		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toMatch(/[\u3040-\u30ff\u4e00-\u9faf]/);
		expect(alert.textContent).toMatch(/\d{1,2}:\d{2}|\d+分/);
	}, 30000);
});

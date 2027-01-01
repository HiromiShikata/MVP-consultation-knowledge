import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import PasswordResetPage from "./index";

beforeEach(() => {
	window.history.replaceState(null, "", "/password-reset");
});

afterEach(() => {
	cleanup();
	window.history.replaceState(null, "", "/");
});

describe("password reset page opened from the mail link", () => {
	it("fills the email and code when the link is followed while the page is already open", async () => {
		render(<PasswordResetPage />);
		expect(
			(screen.getByLabelText("確認コード") as HTMLInputElement).value,
		).toBe("");

		window.location.hash = "#email=owner%40example.com&code=123456";

		await waitFor(() => {
			expect(
				(screen.getByLabelText("メールアドレス") as HTMLInputElement).value,
			).toBe("owner@example.com");
			expect(
				(screen.getByLabelText("確認コード") as HTMLInputElement).value,
			).toBe("123456");
		});
	});
});

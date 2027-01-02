import { describe, expect, it } from "vitest";
import { ApiError } from "../../../adapter/repository/http/apiRequest";
import { twoFactorFailureMessage } from "./twoFactorFailureMessage";

describe("twoFactorFailureMessage", () => {
	it("tells a wrong or expired code apart from the rest", () => {
		expect(
			twoFactorFailureMessage(new ApiError(401, "invalidCredentials")),
		).toBe("認証コードが正しくないか、期限が切れています");
	});

	it("shows the wait message when the attempts are locked", () => {
		expect(twoFactorFailureMessage(new ApiError(429, "twoFactorLocked"))).toBe(
			"続けて間違えたため、しばらく待ってからやり直してください",
		);
	});

	it("shows the expiry message when the challenge has expired", () => {
		expect(twoFactorFailureMessage(new ApiError(410, "twoFactorExpired"))).toBe(
			"期限が切れました。ログインからやり直してください",
		);
	});

	it("falls back to the code message for an unknown failure", () => {
		expect(twoFactorFailureMessage(null)).toBe(
			"認証コードが正しくないか、期限が切れています",
		);
	});
});

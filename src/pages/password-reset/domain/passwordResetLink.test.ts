import { describe, expect, it } from "vitest";
import { passwordResetLinkValues } from "./passwordResetLink";

describe("passwordResetLinkValues", () => {
	it("reads the email and code after the #", () => {
		expect(
			passwordResetLinkValues("#email=user%40example.test&code=123456"),
		).toEqual({ email: "user@example.test", code: "123456" });
	});

	it("returns null when the fragment has no code", () => {
		expect(passwordResetLinkValues("#email=user%40example.test")).toBeNull();
		expect(passwordResetLinkValues("")).toBeNull();
	});
});

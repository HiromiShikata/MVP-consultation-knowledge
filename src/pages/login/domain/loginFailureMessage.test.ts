import { describe, expect, it } from "vitest";
import { ApiError } from "../../../adapter/repository/http/apiRequest";
import { loginFailureMessage } from "./loginFailureMessage";

describe("loginFailureMessage", () => {
	it.each([
		{
			name: "invalid credentials",
			failure: new ApiError(401, "invalidCredentials"),
			message: "メールアドレスかパスワードが正しくありません",
		},
		{
			name: "stopped tenant",
			failure: new ApiError(403, "tenantStopped"),
			message: "このテナントは停止中のため、ログインできません",
		},
		{
			name: "network failure",
			failure: null,
			message: "ログインに失敗しました",
		},
		{
			name: "unknown code",
			failure: new ApiError(500, null),
			message: "ログインに失敗しました",
		},
	])("returns the message for $name", ({ failure, message }) => {
		expect(loginFailureMessage(failure)).toBe(message);
	});
});

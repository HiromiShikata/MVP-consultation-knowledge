import { describe, expect, it } from "vitest";
import { ApiError } from "../repository/http/apiRequest";
import { apiFailureMessage } from "./apiFailureMessage";

describe("apiFailureMessage monthly usage limit", () => {
	it.each([
		{
			name: "recording limit, reset at the start of the next UTC month (JST 9:00)",
			body: {
				error: {
					code: "monthlyUsageLimitReached",
					limitKind: "recordingSeconds",
					resetAtIso: "2027-02-01T00:00:00.000Z",
				},
			},
			expected:
				"今月の録音時間の上限に達しました。2月1日 9時（日本時間）に戻ります",
		},
		{
			name: "question limit, reset at year end",
			body: {
				error: {
					code: "monthlyUsageLimitReached",
					limitKind: "questionCount",
					resetAtIso: "2027-01-01T00:00:00.000Z",
				},
			},
			expected:
				"今月の質問の回数の上限に達しました。1月1日 9時（日本時間）に戻ります",
		},
		{
			name: "unknown limit kind falls back to the status message",
			body: {
				error: {
					code: "monthlyUsageLimitReached",
					limitKind: "other",
					resetAtIso: "2027-01-01T00:00:00.000Z",
				},
			},
			expected: "この操作の権限がありません",
		},
	])("$name", ({ body, expected }) => {
		const failure = new ApiError(403, "monthlyUsageLimitReached", body);
		expect(apiFailureMessage(failure)).toBe(expected);
	});
});

describe("apiFailureMessage checkout in progress", () => {
	it("tells the user that the payment procedure is being prepared", () => {
		expect(
			apiFailureMessage(
				new ApiError(409, "checkoutInProgress", {
					error: { code: "checkoutInProgress" },
				}),
			),
		).toBe(
			"お支払いの手続きを準備中です。しばらくしてから、もう一度お試しください",
		);
	});
});

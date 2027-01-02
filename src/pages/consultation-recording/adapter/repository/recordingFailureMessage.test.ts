import { describe, expect, it } from "vitest";
import { ApiError } from "../../../../adapter/repository/http/apiRequest";
import { recordingFailureMessage } from "./recordingFailureMessage";

describe("recording failure message", () => {
	it("shows the limit kind and the return time when the monthly limit is reached", () => {
		const error = new ApiError(403, "monthlyUsageLimitReached", {
			error: {
				code: "monthlyUsageLimitReached",
				limitKind: "recordingSeconds",
				resetAtIso: "2027-02-01T00:00:00.000Z",
			},
		});
		expect(recordingFailureMessage(error)).toBe(
			"今月の録音時間の上限に達しました。2月1日 9時（日本時間）に戻ります",
		);
	});

	it("keeps the generic message for other API errors", () => {
		expect(recordingFailureMessage(new ApiError(500, null))).toBe(
			"送信できませんでした（500）",
		);
	});
});

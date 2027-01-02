import { describe, expect, it } from "vitest";
import { ApiError } from "../repository/http/apiRequest";
import { apiFailureMessage } from "./apiFailureMessage";

describe("apiFailureMessage AI daily limit", () => {
	it.each([
		{
			name: "the daily limit response",
			failure: new ApiError(503, "aiDailyLimit"),
			message:
				"AI の本日の利用量の上限に達しました。1 日の利用量は日本時間の毎日 9:00 にリセットされます。設定や利用状況によっては、その後も AI を利用できない場合があります",
		},
	])("maps $name to the approved message", ({ failure, message }) => {
		expect(apiFailureMessage(failure)).toBe(message);
	});
});

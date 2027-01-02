import { describe, expect, it } from "vitest";
import { formatDuration, usageViewOf } from "./usageView";

describe("usage view", () => {
	it("formats seconds as hours and minutes", () => {
		expect(formatDuration(0)).toBe("0 分");
		expect(formatDuration(90)).toBe("1 分");
		expect(formatDuration(3 * 3600 + 20 * 60 + 59)).toBe("3 時間 20 分");
	});

	it("shows used over limit, the remaining amount, and the return time in JST", () => {
		const view = usageViewOf({
			utcMonth: "2027-01",
			recordingSeconds: 9 * 3600,
			questionCount: 42,
			limit: { recordingSeconds: 10 * 3600, questionCount: 100 },
			resetAtIso: "2027-02-01T00:00:00.000Z",
		});
		expect(view.recording).toEqual({
			label: "録音時間",
			value: 9 * 3600,
			max: 10 * 3600,
			valueText: "9 時間 0 分 / 10 時間 0 分",
			remainingText: "残り 1 時間 0 分",
		});
		expect(view.question.valueText).toBe("42 回 / 100 回");
		expect(view.question.remainingText).toBe("残り 58 回");
		expect(view.resetText).toBe("2月1日 9時（日本時間）");
	});

	it("says the limit is reached when nothing remains", () => {
		const view = usageViewOf({
			utcMonth: "2027-01",
			recordingSeconds: 600,
			questionCount: 100,
			limit: { recordingSeconds: 600, questionCount: 100 },
			resetAtIso: "2027-02-01T00:00:00.000Z",
		});
		expect(view.recording.remainingText).toBe("上限に達しました");
		expect(view.question.remainingText).toBe("上限に達しました");
	});
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usageViewOf } from "../../domain/usageView";
import UsagePanel from "./UsagePanel";

describe("usage panel", () => {
	it("shows both meters with their values and the return time", () => {
		render(
			<UsagePanel
				view={usageViewOf({
					utcMonth: "2027-01",
					recordingSeconds: 600,
					questionCount: 3,
					limit: { recordingSeconds: 36000, questionCount: 100 },
					resetAtIso: "2027-02-01T00:00:00.000Z",
				})}
			/>,
		);
		expect(screen.getByRole("progressbar", { name: "録音時間" })).toBeTruthy();
		expect(
			screen.getByRole("progressbar", { name: "質問の回数" }),
		).toBeTruthy();
		expect(screen.getByText("3 回 / 100 回")).toBeTruthy();
		expect(screen.getByText("2月1日 9時（日本時間）")).toBeTruthy();
	});
});

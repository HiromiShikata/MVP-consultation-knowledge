import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import ConsultationListView from "./ConsultationListView";

afterEach(cleanup);

const query = { tab: "all" as const, q: "", offset: 0 };
const emptyCounts = { all: 0, awaitingReview: 0, confirmed: 0 };

describe("ConsultationListView", () => {
	it.each([
		{
			name: "shows the permission message for a forbidden state",
			state: { status: "forbidden" as const },
			text: "この画面を見る権限がありません",
		},
		{
			name: "shows a retry for a failed load",
			state: { status: "failed" as const },
			text: "再試行",
		},
		{
			name: "shows the register link when nothing is registered",
			state: {
				status: "ready" as const,
				data: {
					items: [],
					total: 0,
					limit: 20,
					offset: 0,
					counts: emptyCounts,
				},
			},
			text: "相談はまだありません",
		},
		{
			name: "shows the no-match message when a filter empties the list",
			state: {
				status: "ready" as const,
				data: {
					items: [],
					total: 0,
					limit: 20,
					offset: 0,
					counts: { all: 2, awaitingReview: 0, confirmed: 2 },
				},
			},
			text: "該当する相談はありません",
		},
	])("$name", ({ state, text }) => {
		render(
			<ConsultationListView
				state={state}
				tenantSlug="sample-kintai"
				query={query}
				canRecord
				onRetry={() => undefined}
				onSearch={() => undefined}
			/>,
		);
		expect(screen.getByText(text)).toBeInTheDocument();
	});
});

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConsultationsPage from "./index";

const query = { tab: "all" as const, q: "", offset: 0 };

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("ConsultationsPage register button", () => {
	it.each([
		{ name: "a user who can record sees it", canRecord: true, shown: true },
		{
			name: "a user who can only view does not see it",
			canRecord: false,
			shown: false,
		},
	])("$name", ({ canRecord, shown }) => {
		vi.stubGlobal(
			"fetch",
			vi.fn(() => Promise.reject(new TypeError("offline"))),
		);
		render(
			<ConsultationsPage
				tenantSlug="sample-kintai"
				query={query}
				canRecord={canRecord}
			/>,
		);
		expect(screen.queryByText("＋ 相談を登録") !== null).toBe(shown);
	});
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AccountPage from "./index";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const account = {
	name: "山田 花子",
	email: "hanako@example.com",
	tenantName: "勤怠サービス（見本）",
	organizationName: null,
};

const failures = [
	{
		name: "HTTP 500",
		failure: async () =>
			new Response(JSON.stringify({ error: { code: "internal" } }), {
				status: 500,
				headers: { "content-type": "application/json" },
			}),
	},
	{
		name: "connection dropped",
		failure: async (): Promise<Response> => {
			throw new TypeError("Failed to fetch");
		},
	},
];

describe("AccountPage when /api/me fails", () => {
	it.each(failures)(
		"shows the failure with a retry button and recovers on retry, $name",
		async ({ failure }) => {
			let failing = true;
			vi.stubGlobal(
				"fetch",
				vi.fn(async () =>
					failing
						? failure()
						: new Response(JSON.stringify(account), {
								status: 200,
								headers: { "content-type": "application/json" },
							}),
				),
			);
			render(<AccountPage />);
			expect(
				await screen.findByText("アカウントを読み込めませんでした"),
			).toBeInTheDocument();
			expect(screen.queryByText("読み込み中")).toBeNull();
			failing = false;
			fireEvent.click(screen.getByRole("button", { name: "再試行" }));
			expect(await screen.findByDisplayValue("山田 花子")).toBeInTheDocument();
			expect(screen.queryByText("読み込み中")).toBeNull();
		},
	);
});

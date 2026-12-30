import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HeaderUserMenu from "./HeaderUserMenu";

afterEach(cleanup);

describe("HeaderUserMenu", () => {
	it("opens the menu and offers the account page and logout", () => {
		render(
			<HeaderUserMenu
				userName="山田 花子"
				onLogout={() => Promise.resolve()}
			/>,
		);
		expect(screen.queryByRole("menu")).toBeNull();
		fireEvent.click(
			screen.getByRole("button", { name: "山田 花子 のメニュー" }),
		);
		expect(
			screen.getByRole("menuitem", { name: "自分のアカウント" }),
		).toBeTruthy();
		expect(screen.getByRole("menuitem", { name: "ログアウト" })).toBeTruthy();
	});

	it("calls logout when the logout item is chosen", () => {
		const onLogout = vi.fn(() => Promise.resolve());
		render(<HeaderUserMenu userName="山田 花子" onLogout={onLogout} />);
		fireEvent.click(
			screen.getByRole("button", { name: "山田 花子 のメニュー" }),
		);
		fireEvent.click(screen.getByRole("menuitem", { name: "ログアウト" }));
		expect(onLogout).toHaveBeenCalledTimes(1);
	});
});

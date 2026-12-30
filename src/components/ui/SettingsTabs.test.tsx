import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsTabs } from "./SettingsTabs";

afterEach(() => {
	cleanup();
});

function mockTabOffsets(currentTabLeft: number, currentTabWidth: number) {
	Object.defineProperty(HTMLElement.prototype, "clientWidth", {
		configurable: true,
		get() {
			return this.classList.contains("settings-tabs") ? 300 : 0;
		},
	});
	Object.defineProperty(HTMLElement.prototype, "offsetLeft", {
		configurable: true,
		get() {
			return this.getAttribute("aria-current") === "page" ? currentTabLeft : 0;
		},
	});
	Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
		configurable: true,
		get() {
			return this.getAttribute("aria-current") === "page" ? currentTabWidth : 0;
		},
	});
}

describe("SettingsTabs", () => {
	it("scrolls its strip to show the current tab", () => {
		mockTabOffsets(320, 80);
		render(
			<SettingsTabs
				items={[
					{
						key: "account",
						label: "アカウント",
						href: "/account",
						current: true,
					},
					{
						key: "members",
						label: "メンバー",
						href: "/members",
						current: false,
					},
				]}
			/>,
		);

		const strip = screen.getByRole("navigation", { name: "設定の項目" });
		expect(strip.scrollLeft).toBe(100);
		expect(strip.scrollTop).toBe(0);
	});

	it("does not scroll when the current tab already fits", () => {
		mockTabOffsets(100, 80);
		render(
			<SettingsTabs
				items={[
					{
						key: "account",
						label: "アカウント",
						href: "/account",
						current: true,
					},
					{
						key: "members",
						label: "メンバー",
						href: "/members",
						current: false,
					},
				]}
			/>,
		);

		const strip = screen.getByRole("navigation", { name: "設定の項目" });
		expect(strip.scrollLeft).toBe(0);
	});
});

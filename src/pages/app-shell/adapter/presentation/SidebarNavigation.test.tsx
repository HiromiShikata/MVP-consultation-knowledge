import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import SidebarNavigation from "./SidebarNavigation";

afterEach(cleanup);

const items = [
	{ key: "home" as const, label: "ホーム", href: "/t/sample-kintai/home" },
	{
		key: "questions" as const,
		label: "質問",
		href: "/t/sample-kintai/questions",
	},
];

describe("SidebarNavigation", () => {
	it("lists every item in order and marks the current one", () => {
		render(<SidebarNavigation items={items} currentKey="questions" />);
		const links = screen.getAllByRole("link");
		expect(links.map((link) => link.textContent)).toEqual(["ホーム", "質問"]);
		expect(
			screen.getByRole("link", { name: "質問" }).getAttribute("aria-current"),
		).toBe("page");
		expect(
			screen.getByRole("link", { name: "ホーム" }).getAttribute("aria-current"),
		).toBeNull();
	});
});

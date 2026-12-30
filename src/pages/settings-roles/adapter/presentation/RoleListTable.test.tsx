import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import RoleListTable from "./RoleListTable";

afterEach(cleanup);

describe("RoleListTable", () => {
	it("shows the fixed role names in Japanese and labels each value for the narrow layout", () => {
		render(
			<RoleListTable
				tenantSlug="sample-kintai"
				roles={[
					{
						id: "r-owner",
						name: "Owner",
						fixed: "owner",
						permissions: ["askQuestion"],
						viewScope: { kind: "wholeTenant" },
					},
				]}
			/>,
		);
		expect(screen.getByRole("cell", { name: "オーナー" })).toBeTruthy();
		const valueCell = screen.getByRole("cell", { name: "1" });
		expect(valueCell.getAttribute("data-label")).toBe("権限");
	});
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ContractNotActiveNotice from "./ContractNotActiveNotice";

describe("ContractNotActiveNotice", () => {
	it("links a contract manager to the billing screen", () => {
		render(
			<ContractNotActiveNotice
				canManageContract
				billingHref="/t/kakuu/settings/billing"
			/>,
		);
		expect(screen.getByText("契約が有効ではありません")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "契約と支払い" })).toHaveAttribute(
			"href",
			"/t/kakuu/settings/billing",
		);
	});

	it("asks a user without the contract permission to contact the Owner", () => {
		render(
			<ContractNotActiveNotice
				canManageContract={false}
				billingHref="/t/kakuu/settings/billing"
			/>,
		);
		expect(screen.queryByRole("link")).toBeNull();
		expect(screen.getByText(/Owner/)).toBeInTheDocument();
	});
});

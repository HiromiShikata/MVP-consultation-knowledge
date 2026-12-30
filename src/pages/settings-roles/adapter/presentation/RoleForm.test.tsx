import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RoleForm from "./RoleForm";

afterEach(cleanup);

const common = {
	organizations: [{ id: "o2", name: "相談部" }],
	readOnly: false,
	busy: false,
	errorMessage: null,
	submitLabel: "登録",
};

describe("RoleForm", () => {
	it("submits the chosen permissions and the whole-tenant scope", () => {
		const onSubmit = vi.fn();
		render(<RoleForm {...common} initial={null} onSubmit={onSubmit} />);
		fireEvent.change(screen.getByLabelText("ロール名"), {
			target: { value: "確認担当" },
		});
		fireEvent.click(screen.getByLabelText("記録の確認"));
		fireEvent.click(screen.getByLabelText("全社"));
		fireEvent.click(screen.getByRole("button", { name: "登録" }));
		expect(onSubmit).toHaveBeenCalledWith({
			name: "確認担当",
			permissions: ["reviewConsultation"],
			viewScope: { kind: "wholeTenant" },
		});
	});

	it("sends the selected organizations with the include-children flag", () => {
		const onSubmit = vi.fn();
		render(<RoleForm {...common} initial={null} onSubmit={onSubmit} />);
		fireEvent.change(screen.getByLabelText("ロール名"), {
			target: { value: "相談担当" },
		});
		fireEvent.click(screen.getByLabelText("選んだ組織"));
		fireEvent.click(screen.getByLabelText("相談部"));
		fireEvent.click(screen.getByLabelText("下の組織も含める"));
		fireEvent.click(screen.getByRole("button", { name: "登録" }));
		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "相談担当",
				viewScope: {
					kind: "selectedOrganizations",
					organizationIds: ["o2"],
					includeChildren: true,
				},
			}),
		);
	});

	it("disables the inputs and hides the submit button for a fixed role", () => {
		render(
			<RoleForm
				{...common}
				initial={{
					name: "Owner",
					permissions: [],
					viewScope: { kind: "wholeTenant" },
				}}
				readOnly
				onSubmit={() => undefined}
			/>,
		);
		expect(screen.getByLabelText("ロール名")).toBeDisabled();
		expect(screen.queryByRole("button", { name: "登録" })).toBeNull();
	});
});

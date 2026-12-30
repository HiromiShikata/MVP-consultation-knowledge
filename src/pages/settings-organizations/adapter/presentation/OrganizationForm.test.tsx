import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OrganizationForm from "./OrganizationForm";

afterEach(cleanup);

describe("OrganizationForm", () => {
	it.each([
		{ name: "root organization", parentValue: "", parentId: null },
		{ name: "child organization", parentValue: "o1", parentId: "o1" },
	])(
		"sends the name and a parent of $name as null or the id",
		({ parentValue, parentId }) => {
			const onSubmit = vi.fn();
			render(
				<OrganizationForm
					initialName=""
					initialParentId={null}
					parentOptions={[{ id: "o1", name: "本社" }]}
					busy={false}
					errorMessage={null}
					submitLabel="登録"
					onSubmit={onSubmit}
				/>,
			);
			fireEvent.change(screen.getByLabelText("組織名"), {
				target: { value: "相談部" },
			});
			fireEvent.change(screen.getByLabelText("親組織"), {
				target: { value: parentValue },
			});
			fireEvent.click(screen.getByRole("button", { name: "登録" }));
			expect(onSubmit).toHaveBeenCalledWith({ name: "相談部", parentId });
		},
	);
});

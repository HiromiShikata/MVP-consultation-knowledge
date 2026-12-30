import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ReferenceDocumentForm from "./ReferenceDocumentForm";

describe("reference document previous version", () => {
	it("offers same-organization documents and allows a predecessor or no predecessor", () => {
		const onChange = vi.fn();
		render(
			<ReferenceDocumentForm
				values={{
					fileName: null,
					name: "規程",
					kind: "internalPolicy",
					organizationId: "office",
					sharedToChildOrganizations: false,
					previousReferenceDocumentId: null,
				}}
				organizations={[
					{ id: "office", name: "総務" },
					{ id: "other", name: "経理" },
				]}
				referenceDocuments={[
					{ id: "earlier", name: "経費の規程", organizationId: "office" },
					{ id: "foreign", name: "別の規程", organizationId: "other" },
				]}
				errors={{}}
				busy={false}
				onChange={onChange}
				onFileSelected={() => undefined}
				onSubmit={() => undefined}
				onCancel={() => undefined}
			/>,
		);
		const select = screen.getByLabelText("前の版");
		expect(select).toHaveValue("");
		expect(
			screen.getByRole("option", { name: "経費の規程" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("option", { name: "別の規程" }),
		).not.toBeInTheDocument();
		fireEvent.change(select, { target: { value: "earlier" } });
		expect(onChange).toHaveBeenLastCalledWith({
			previousReferenceDocumentId: "earlier",
		});
		fireEvent.change(select, { target: { value: "" } });
		expect(onChange).toHaveBeenLastCalledWith({
			previousReferenceDocumentId: null,
		});
	});
});

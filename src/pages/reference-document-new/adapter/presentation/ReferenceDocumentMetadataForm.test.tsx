import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ReferenceDocumentForm, {
	type ReferenceDocumentFormProps,
} from "./ReferenceDocumentForm";

const values = {
	fileName: null,
	name: "手順書",
	kind: "procedure" as const,
	organizationId: "org-1",
	sharedToChildOrganizations: false,
	version: "2",
	issuingDepartment: "総務",
	lastUpdatedAt: "2026-12-01",
	url: "https://example.org/policy",
};

const props: ReferenceDocumentFormProps = {
	values,
	organizations: [{ id: "org-1", name: "本部" }],
	errors: {},
	busy: false,
	onChange: () => undefined,
	onFileSelected: () => undefined,
	onSubmit: () => undefined,
	onCancel: () => undefined,
};

describe("reference document metadata form", () => {
	it("offers the three document categories", () => {
		render(<ReferenceDocumentForm {...props} />);
		const select = screen.getByLabelText("種類");
		expect(
			within(select).getByRole("option", { name: "社内の規程" }),
		).toHaveValue("internalPolicy");
		expect(
			within(select).getByRole("option", { name: "公式のページ" }),
		).toHaveValue("officialPage");
		expect(within(select).getByRole("option", { name: "その他" })).toHaveValue(
			"other",
		);
	});
	it.each([
		{ label: "版", current: "2", next: "3", key: "version" },
		{
			label: "発行部署",
			current: "総務",
			next: "経理",
			key: "issuingDepartment",
		},
		{
			label: "最終更新日",
			current: "2026-12-01",
			next: "2026-12-02",
			key: "lastUpdatedAt",
		},
		{
			label: "ホームページの URL",
			current: "https://example.org/policy",
			next: "https://example.org/new",
			key: "url",
		},
	])("shows and changes $label", ({ label, current, next, key }) => {
		const onChange = vi.fn();
		render(<ReferenceDocumentForm {...props} onChange={onChange} />);
		const input = screen.getByLabelText(label);
		expect(input).toHaveValue(current);
		fireEvent.change(input, { target: { value: next } });
		expect(onChange).toHaveBeenCalledWith({ [key]: next });
	});
});

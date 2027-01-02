import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SignUpAccountForm from "./SignUpAccountForm";

const TENANT_URL_PREFIX = "https://sample.example.com/t/";

const renderForm = (slug: string) =>
	render(
		<SignUpAccountForm
			values={{
				companyName: "",
				slug,
				name: "",
				email: "",
				password: "",
			}}
			onFieldChange={vi.fn()}
			errorMessage={null}
			busy={false}
			onSubmit={vi.fn()}
			tenantUrlPrefix={TENANT_URL_PREFIX}
		/>,
	);

describe("SignUpAccountForm tenant URL", () => {
	it.each([
		["before input", "", TENANT_URL_PREFIX],
		["after input", "sample-corp", `${TENANT_URL_PREFIX}sample-corp`],
	])("shows the full URL %s", (_label, slug, expectedUrl) => {
		renderForm(slug);
		expect(screen.getByText(expectedUrl)).toBeInTheDocument();
	});
});

describe("SignUpAccountForm legal links", () => {
	it("lists the commercial transactions notice beside the terms and privacy policy links", () => {
		renderForm("");
		const legal = screen.getByRole("navigation", { name: "規約" });
		expect(
			within(legal)
				.getAllByRole("link")
				.map((link) => [link.textContent, link.getAttribute("href")]),
		).toEqual([
			["利用規約", "/terms"],
			["プライバシーポリシー", "/privacy"],
			["特定商取引法に基づく表示", "/legal/commercial-transactions"],
		]);
	});
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.fn();
vi.mock("../../adapter/repository/http/apiRequest", async () => {
	const actual = await vi.importActual<
		typeof import("../../adapter/repository/http/apiRequest")
	>("../../adapter/repository/http/apiRequest");
	return {
		...actual,
		apiRequest: (...args: unknown[]) =>
			typeof args[0] === "string" && args[0].startsWith("/reference-documents?")
				? Promise.resolve({ items: [], total: 0 })
				: apiRequest(...args),
	};
});

const extractPdfText = vi.fn();
vi.mock("./adapter/pdf/extractPdfText", () => ({
	extractPdfText: (...args: unknown[]) => extractPdfText(...args),
}));

import ReferenceDocumentNewPage from "./index";

const manageable = {
	organizations: [{ id: "org-care", name: "業務支援部" }],
};

const pdfFile = (name: string) =>
	new File([new Uint8Array([37, 80, 68, 70])], name, {
		type: "application/pdf",
	});

afterEach(() => {
	apiRequest.mockReset();
	extractPdfText.mockReset();
});

describe("ReferenceDocumentNewPage", () => {
	it("offers only the organizations the user may register into", async () => {
		apiRequest.mockResolvedValue(manageable);
		render(
			<ReferenceDocumentNewPage
				tenantSlug="sample-kintai"
				permissions={["manageReferenceDocuments"]}
			/>,
		);
		const select = await screen.findByLabelText("見られる組織");
		await waitFor(() =>
			expect(
				Array.from(select.querySelectorAll("option")).map((o) => o.textContent),
			).toEqual(["選択してください", "業務支援部"]),
		);
		expect(apiRequest).toHaveBeenCalledWith(
			"/reference-documents/manageable-organizations",
		);
	});

	it("shows no registration form to a user without the document permission", () => {
		render(
			<ReferenceDocumentNewPage
				tenantSlug="sample-kintai"
				permissions={["recordConsultation"]}
			/>,
		);
		expect(
			screen.getByText("この画面を見る権限がありません"),
		).toBeInTheDocument();
		expect(apiRequest).not.toHaveBeenCalled();
	});

	it("takes a PDF's extracted text and names the document after the file", async () => {
		apiRequest.mockResolvedValue(manageable);
		extractPdfText.mockResolvedValue({
			ok: true,
			text: "一段落目\n\n二段落目",
		});
		render(
			<ReferenceDocumentNewPage
				tenantSlug="sample-kintai"
				permissions={["manageReferenceDocuments"]}
			/>,
		);
		const input = await screen.findByLabelText(/ファイル/, {
			selector: "input",
		});
		fireEvent.change(input, {
			target: { files: [pdfFile("CSVファイル.pdf")] },
		});
		await waitFor(() =>
			expect(screen.getByLabelText("資料名")).toHaveValue("CSVファイル"),
		);
		await waitFor(() => expect(extractPdfText).toHaveBeenCalledTimes(1));
	});

	it.each([
		{
			name: "a PDF without a text layer is refused with the reason",
			extraction: { ok: false, reason: "noText" },
			message:
				"PDF から文字を取り出せませんでした（文字のない PDF は登録できません）",
		},
		{
			name: "a PDF that cannot be read is refused with the reason",
			extraction: { ok: false, reason: "unreadable" },
			message: "PDF を読み込めませんでした",
		},
	])("$name", async ({ extraction, message }) => {
		apiRequest.mockResolvedValue(manageable);
		extractPdfText.mockResolvedValue(extraction);
		render(
			<ReferenceDocumentNewPage
				tenantSlug="sample-kintai"
				permissions={["manageReferenceDocuments"]}
			/>,
		);
		const input = await screen.findByLabelText(/ファイル/, {
			selector: "input",
		});
		fireEvent.change(input, { target: { files: [pdfFile("blank.pdf")] } });
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
	});
});

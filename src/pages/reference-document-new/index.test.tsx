import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../adapter/repository/http/apiRequest";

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

const { extractPdfText, createReferenceDocument } = vi.hoisted(() => ({
	extractPdfText: vi.fn(),
	createReferenceDocument: vi.fn(),
}));
vi.mock(
	"../reference-documents/adapter/repository/useReferenceDocuments",
	async () => {
		const actual = await vi.importActual<
			typeof import("../reference-documents/adapter/repository/useReferenceDocuments")
		>("../reference-documents/adapter/repository/useReferenceDocuments");
		return {
			...actual,
			createReferenceDocument: (
				...args: Parameters<typeof actual.createReferenceDocument>
			) =>
				createReferenceDocument.getMockImplementation()
					? createReferenceDocument(...args)
					: actual.createReferenceDocument(...args),
		};
	},
);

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

const textFile = (name: string) =>
	new File(["本文"], name, { type: "text/plain" });

afterEach(() => {
	apiRequest.mockReset();
	extractPdfText.mockReset();
	createReferenceDocument.mockReset();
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

	it("shows the daily limit reset message when registration reaches the AI limit", async () => {
		apiRequest.mockImplementation((path: string) => {
			if (path === "/reference-documents/manageable-organizations")
				return Promise.resolve(manageable);
			if (path === "/reference-documents")
				return Promise.reject(new ApiError(503, "aiDailyLimit"));
			return Promise.resolve({ items: [], total: 0 });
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
		fireEvent.change(input, { target: { files: [textFile("guide.txt")] } });
		await waitFor(() =>
			expect(screen.getByLabelText("資料名")).toHaveValue("guide"),
		);
		fireEvent.change(screen.getByLabelText("見られる組織"), {
			target: { value: "org-care" },
		});
		fireEvent.click(screen.getByRole("button", { name: "資料を登録" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"AI の本日の利用量の上限に達したため、資料を登録できませんでした。1 日の利用量は日本時間の毎日 9:00 にリセットされます。設定や利用状況によっては、その後も AI を利用できない場合があります",
		);
	});
	it.each([
		{ name: "PDF then text", first: "pdf", second: "text" },
		{ name: "text then PDF", first: "text", second: "pdf" },
	])(
		"keeps the submitted name and text from the latest $name selection",
		async ({ first, second }) => {
			apiRequest.mockResolvedValue(manageable);
			createReferenceDocument.mockResolvedValue(undefined);
			let resolvePdf!: (value: { ok: true; text: string }) => void;
			let resolveText!: (value: string) => void;
			const pdfExtraction = new Promise<{ ok: true; text: string }>(
				(resolve) => {
					resolvePdf = resolve;
				},
			);
			const textRead = new Promise<string>((resolve) => {
				resolveText = resolve;
			});
			extractPdfText.mockReturnValue(pdfExtraction);
			const makeFile = (
				file: File,
				method: "text" | "arrayBuffer",
				value: Promise<unknown>,
			) => {
				Object.defineProperty(file, method, { value: () => value });
				return file;
			};
			const pdf = makeFile(
				pdfFile("policy.pdf"),
				"arrayBuffer",
				Promise.resolve(new ArrayBuffer(1)),
			);
			const text = makeFile(
				new File(["text"], "latest.md", { type: "text/markdown" }),
				"text",
				textRead,
			);
			render(
				<ReferenceDocumentNewPage
					tenantSlug="sample-kintai"
					permissions={["manageReferenceDocuments"]}
				/>,
			);
			const input = await screen.findByLabelText(/ファイル/, {
				selector: "input",
			});
			const selections = { pdf, text };
			fireEvent.change(input, {
				target: { files: [selections[first as "pdf" | "text"]] },
			});
			fireEvent.change(input, {
				target: { files: [selections[second as "pdf" | "text"]] },
			});
			if (second === "text") resolveText("latest text");
			if (second === "pdf") resolvePdf({ ok: true, text: "latest PDF text" });
			if (first === "pdf") resolvePdf({ ok: true, text: "stale PDF text" });
			if (first === "text") resolveText("stale text");
			await waitFor(() =>
				expect(
					screen.getByText(second === "pdf" ? "policy.pdf" : "latest.md"),
				).toBeInTheDocument(),
			);
			fireEvent.change(screen.getByLabelText("見られる組織"), {
				target: { value: "org-care" },
			});
			const form = screen
				.getByRole("button", { name: "資料を登録" })
				.closest("form");
			if (!form) throw new Error("form not found");
			fireEvent.submit(form);
			await waitFor(() =>
				expect(createReferenceDocument).toHaveBeenCalledTimes(1),
			);
			const payload = createReferenceDocument.mock.calls[0][0];
			expect(payload.name).toBe(second === "pdf" ? "policy" : "latest");
			expect(payload.text).toBe(
				second === "pdf" ? "latest PDF text" : "latest text",
			);
		},
	);
});

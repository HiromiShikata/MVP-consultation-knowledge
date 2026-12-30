import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import {
	getDocument,
	GlobalWorkerOptions,
} from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";
import {
	type PdfTextRun,
	paragraphsOfPdfPages,
} from "../../domain/referenceDocumentPdf";

export type PdfTextExtraction =
	{ ok: true; text: string } | { ok: false; reason: "unreadable" | "noText" };

const isTextItem = (item: unknown): item is TextItem =>
	typeof item === "object" && item !== null && "str" in item;

// Reads the text layer of a PDF in the browser. A PDF without a text layer
// (for example a scanned image) yields reason "noText".
export async function extractPdfText(
	data: ArrayBuffer,
): Promise<PdfTextExtraction> {
	if (typeof window !== "undefined")
		GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
	const task = getDocument({ data: new Uint8Array(data) });
	let document: PDFDocumentProxy;
	try {
		document = await task.promise;
	} catch {
		await task.destroy();
		return { ok: false, reason: "unreadable" };
	}
	try {
		const pages: PdfTextRun[][] = [];
		for (let number = 1; number <= document.numPages; number += 1) {
			const page = await document.getPage(number);
			const content = await page.getTextContent();
			pages.push(
				content.items.filter(isTextItem).map((item) => ({
					text: item.str,
					hasEndOfLine: item.hasEOL,
					baselineY: item.transform[5],
					fontHeight: item.height,
				})),
			);
		}
		const paragraphs = paragraphsOfPdfPages(pages);
		if (paragraphs.length === 0) return { ok: false, reason: "noText" };
		return { ok: true, text: paragraphs.join("\n\n") };
	} finally {
		await task.destroy();
	}
}

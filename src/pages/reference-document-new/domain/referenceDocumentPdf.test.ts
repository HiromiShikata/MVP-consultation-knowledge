import { describe, expect, it } from "vitest";
import { type PdfTextRun, paragraphsOfPdfPages } from "./referenceDocumentPdf";

const run = (
	text: string,
	baselineY: number,
	options: { hasEndOfLine?: boolean; fontHeight?: number } = {},
): PdfTextRun => ({
	text,
	hasEndOfLine: options.hasEndOfLine ?? false,
	baselineY,
	fontHeight: options.fontHeight ?? 10,
});

describe("paragraphsOfPdfPages", () => {
	it.each([
		{
			name: "no pages make no paragraphs",
			pages: [],
			expected: [],
		},
		{
			name: "a page with only spaces makes no paragraph",
			pages: [[run("  ", 700, { hasEndOfLine: true })]],
			expected: [],
		},
		{
			name: "runs on one baseline join into one line",
			pages: [
				[
					run("CSVファイルの", 700),
					run("注文方法", 700, { hasEndOfLine: true }),
				],
			],
			expected: ["CSVファイルの注文方法"],
		},
		{
			name: "consecutive lines with a normal gap stay in one paragraph",
			pages: [
				[
					run("一行目", 700, { hasEndOfLine: true }),
					run("二行目", 686, { hasEndOfLine: true }),
				],
			],
			expected: ["一行目\n二行目"],
		},
		{
			name: "a blank vertical gap starts a new paragraph",
			pages: [
				[
					run("一段落目", 700, { hasEndOfLine: true }),
					run("二段落目", 650, { hasEndOfLine: true }),
				],
			],
			expected: ["一段落目", "二段落目"],
		},
		{
			name: "a page break starts a new paragraph even without a gap",
			pages: [
				[run("一ページ目", 700, { hasEndOfLine: true })],
				[run("二ページ目", 700, { hasEndOfLine: true })],
			],
			expected: ["一ページ目", "二ページ目"],
		},
	])("$name", ({ pages, expected }) => {
		expect(paragraphsOfPdfPages(pages)).toEqual(expected);
	});
});

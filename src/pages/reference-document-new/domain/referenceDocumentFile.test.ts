import { describe, expect, it } from "vitest";
import {
	isReferenceDocumentPdfFile,
	referenceDocumentContentTypeOf,
	referenceDocumentNameAfterFileSelected,
	referenceDocumentNameFromFile,
} from "./referenceDocumentFile";

describe("referenceDocumentNameAfterFileSelected", () => {
	it.each([
		{
			name: "an empty name takes the new file's name",
			input: {
				currentName: "",
				previousFileName: null,
				fileName: "CSVファイル.pdf",
			},
			expected: "CSVファイル",
		},
		{
			name: "a name still derived from the previous file is replaced",
			input: {
				currentName: "blank",
				previousFileName: "blank.pdf",
				fileName: "CSVファイル.pdf",
			},
			expected: "CSVファイル",
		},
		{
			name: "a name the user typed is kept",
			input: {
				currentName: "社内の手順",
				previousFileName: "blank.pdf",
				fileName: "CSVファイル.pdf",
			},
			expected: "社内の手順",
		},
	])("$name", ({ input, expected }) => {
		expect(referenceDocumentNameAfterFileSelected(input)).toBe(expected);
	});
});

describe("isReferenceDocumentPdfFile", () => {
	it.each([
		{ name: "a .pdf file is a PDF", fileName: "catalog.pdf", expected: true },
		{
			name: "the extension is case-insensitive",
			fileName: "CATALOG.PDF",
			expected: true,
		},
		{
			name: "a .txt file is not a PDF",
			fileName: "guide.txt",
			expected: false,
		},
		{
			name: "a .pdf inside the name is not a PDF",
			fileName: "pdf.txt",
			expected: false,
		},
	])("$name", ({ fileName, expected }) => {
		expect(isReferenceDocumentPdfFile(fileName)).toBe(expected);
	});
});

describe("referenceDocumentContentTypeOf", () => {
	it.each([
		{
			name: "a .txt file is plain text",
			fileName: "CSVファイル.txt",
			expected: "text/plain",
		},
		{
			name: "a .md file is markdown",
			fileName: "guide.md",
			expected: "text/markdown",
		},
		{
			name: "the extension is case-insensitive",
			fileName: "GUIDE.MD",
			expected: "text/markdown",
		},
		{
			name: "a name without the extension is not accepted",
			fileName: "txt",
			expected: null,
		},
	])("$name", ({ fileName, expected }) => {
		expect(referenceDocumentContentTypeOf(fileName)).toBe(expected);
	});
});

describe("referenceDocumentNameFromFile", () => {
	it.each([
		{
			name: "drops the .txt extension",
			fileName: "CSV取り込み手順.txt",
			expected: "CSV取り込み手順",
		},
		{
			name: "drops the .md extension and trims spaces",
			fileName: " guide .md",
			expected: "guide",
		},
		{
			name: "drops the .pdf extension",
			fileName: "CSV取り込み手順.pdf",
			expected: "CSV取り込み手順",
		},
		{
			name: "keeps a name without a known extension",
			fileName: "memo.docx",
			expected: "memo.docx",
		},
		{
			name: "cuts a long name to 100 characters",
			fileName: `${"あ".repeat(120)}.txt`,
			expected: "あ".repeat(100),
		},
	])("$name", ({ fileName, expected }) => {
		expect(referenceDocumentNameFromFile(fileName)).toBe(expected);
	});
});

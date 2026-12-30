import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractPdfText } from "./extractPdfText";

const sampleFile = (name: string) =>
	readFileSync(new URL(`./testdata/${name}`, import.meta.url));

const bytesOf = (buffer: Buffer): ArrayBuffer =>
	buffer.buffer.slice(
		buffer.byteOffset,
		buffer.byteOffset + buffer.byteLength,
	) as ArrayBuffer;

describe("extractPdfText", () => {
	it.each([
		{
			name: "a Japanese PDF gives its paragraphs in reading order, a blank gap and a page break separating them",
			file: "sample-japanese.pdf",
			expected: {
				ok: true,
				text: [
					"架空の案内書類",
					"一つ目の段落は、架空の受付時間を書いた文です。\n同じ段落の二行目では、架空の窓口を案内します。",
					"二つ目の段落は、架空の料金表の場所を示します。",
					"三つ目の段落は、二ページ目にある架空の連絡先です。",
				].join("\n\n"),
			},
		},
		{
			name: "a PDF with no text layer is refused as noText",
			file: "blank.pdf",
			expected: { ok: false, reason: "noText" },
		},
		{
			name: "bytes that are not a PDF are refused as unreadable",
			file: null,
			expected: { ok: false, reason: "unreadable" },
		},
	])("$name", async ({ file, expected }) => {
		const data =
			file === null
				? bytesOf(Buffer.from("not a pdf"))
				: bytesOf(sampleFile(file));
		expect(await extractPdfText(data)).toEqual(expected);
	});
});

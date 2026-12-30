import { describe, expect, it } from "vitest";
import { splitReferenceDocumentTextWithHeadings } from "./referenceDocumentPassages";

describe("splitReferenceDocumentTextWithHeadings", () => {
	it("associates Markdown headings with following passages and leaves earlier passages without a heading", () => {
		expect(
			splitReferenceDocumentTextWithHeadings(
				"前書き\n\n# 手続き\n申請する。\n\n承認を待つ。\n\n## 確認\n記録する。",
			),
		).toEqual([
			{ text: "前書き", heading: null },
			{ text: "# 手続き\n申請する。", heading: "手続き" },
			{ text: "承認を待つ。", heading: "手続き" },
			{ text: "## 確認\n記録する。", heading: "確認" },
		]);
	});

	it("retains the heading when a long paragraph is split", () => {
		const passages = splitReferenceDocumentTextWithHeadings(
			`# 手順\n${"あ".repeat(900)}`,
		);
		expect(passages).toHaveLength(2);
		expect(passages.map((passage) => passage.heading)).toEqual([
			"手順",
			"手順",
		]);
		expect(passages.map((passage) => passage.text).join("")).toBe(
			`# 手順\n${"あ".repeat(900)}`,
		);
	});

	it("splits at each Markdown heading even without a blank line and preserves the content", () => {
		const input = "前書き\n# 手続き\n申請する。\n## 確認\n記録する。";
		const passages = splitReferenceDocumentTextWithHeadings(input);
		expect(passages).toEqual([
			{ text: "前書き", heading: null },
			{ text: "# 手続き\n申請する。", heading: "手続き" },
			{ text: "## 確認\n記録する。", heading: "確認" },
		]);
		expect(passages.map((passage) => passage.text).join("\n")).toBe(input);
	});

	it("keeps heading-only paragraphs and assigns the heading to later content", () => {
		expect(
			splitReferenceDocumentTextWithHeadings(
				"# 手続き\n\n申請する。\n\n## 確認\n\n記録する。",
			),
		).toEqual([
			{ text: "# 手続き", heading: "手続き" },
			{ text: "申請する。", heading: "手続き" },
			{ text: "## 確認", heading: "確認" },
			{ text: "記録する。", heading: "確認" },
		]);
	});

	it("leaves ordinary unheaded paragraphs without a heading", () => {
		expect(
			splitReferenceDocumentTextWithHeadings("前書き\n普通の行\n\n記録する。"),
		).toEqual([
			{ text: "前書き\n普通の行", heading: null },
			{ text: "記録する。", heading: null },
		]);
	});
});

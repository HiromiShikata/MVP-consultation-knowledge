import { describe, expect, it } from "vitest";
import { documentHeading, documentQuote } from "./documentQuote";

describe("documentQuote", () => {
	it("omits headings and Markdown markers while retaining the body", () => {
		expect(
			documentQuote(
				"# 1. 締切\n- **翌月第3営業日**までです。\n| 内容 | 金額 |\n| --- | --- |\n| 交通費 | 100円 |",
			),
		).toBe("翌月第3営業日までです。 内容 金額 交通費 100円");
	});
	it("cleans the heading label separately from the quote", () => {
		expect(documentHeading("# 1. 経費申請の締切")).toBe("経費申請の締切");
	});
	it("does not show a heading when it is the entire excerpt", () => {
		expect(documentQuote("# 締切")).toBe("");
	});
});

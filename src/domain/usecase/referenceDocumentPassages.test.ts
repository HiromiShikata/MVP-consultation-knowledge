import { describe, expect, it } from "vitest";
import {
	REFERENCE_PASSAGE_MAX_CHARACTERS,
	splitReferenceDocumentText,
} from "./referenceDocumentPassages";

const sentences = (count: number, length: number) =>
	Array.from({ length: count }, () => `${"あ".repeat(length - 1)}。`).join("");

describe("splitReferenceDocumentText long input", () => {
	it("splits a 1,000,000-character paragraph within the time budget without losing characters", () => {
		const input = "あ".repeat(999_999) + "。";
		const started = performance.now();
		const passages = splitReferenceDocumentText(input);
		const elapsedMilliseconds = performance.now() - started;
		expect(elapsedMilliseconds).toBeLessThan(2000);
		expect(passages.join("")).toBe(input);
		expect(
			passages.every(
				(passage) =>
					Array.from(passage).length <= REFERENCE_PASSAGE_MAX_CHARACTERS,
			),
		).toBe(true);
	});
});

describe("splitReferenceDocumentText", () => {
	it.each([
		{
			name: "splits at blank lines and drops empty paragraphs",
			input: "一段目\n\n\n\n二段目\r\n\r\n  \n三段目",
			expected: ["一段目", "二段目", "三段目"],
		},
		{
			name: "keeps single line breaks inside a paragraph",
			input: "一行目\n二行目",
			expected: ["一行目\n二行目"],
		},
		{
			name: "returns no passages for blank text",
			input: " \n\n \r\n ",
			expected: [],
		},
		{
			name: "cuts a long paragraph after the last sentence end within 800 characters",
			input: sentences(3, 300),
			expected: [sentences(2, 300), sentences(1, 300)],
		},
		{
			name: "cuts a long paragraph at 800 characters when no sentence end is in range",
			input: "あ".repeat(REFERENCE_PASSAGE_MAX_CHARACTERS + 5),
			expected: ["あ".repeat(REFERENCE_PASSAGE_MAX_CHARACTERS), "あ".repeat(5)],
		},
		{
			name: "keeps a paragraph of exactly 800 characters whole",
			input: "あ".repeat(REFERENCE_PASSAGE_MAX_CHARACTERS),
			expected: ["あ".repeat(REFERENCE_PASSAGE_MAX_CHARACTERS)],
		},
	])("$name", ({ input, expected }) => {
		expect(splitReferenceDocumentText(input)).toEqual(expected);
	});

	it("keeps every passage within 800 characters", () => {
		const passages = splitReferenceDocumentText(sentences(20, 137));
		expect(passages.length).toBeGreaterThan(1);
		for (const passage of passages)
			expect(Array.from(passage).length).toBeLessThanOrEqual(
				REFERENCE_PASSAGE_MAX_CHARACTERS,
			);
		expect(passages.join("")).toBe(sentences(20, 137));
	});
});

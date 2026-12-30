import { describe, expect, it } from "vitest";
import { formatFileSize, uploadRejectionMessage } from "./uploadView";

describe("formatFileSize", () => {
	it.each([
		{ bytes: 500, expected: "1 KB" },
		{ bytes: 5 * 1024 * 1024, expected: "5 MB" },
		{ bytes: 1.2 * 1024 * 1024 * 1024, expected: "1.2 GB" },
	])("formats $bytes bytes as $expected", ({ bytes, expected }) => {
		expect(formatFileSize(bytes)).toBe(expected);
	});
});

describe("uploadRejectionMessage", () => {
	it.each([
		{
			reason: "unsupportedFormat" as const,
			expected: "この形相談には対応していません（.wav、.m4a、.mp3、.mp4）",
		},
		{ reason: "tooLarge" as const, expected: "ファイルは 2 GB までです" },
		{ reason: "empty" as const, expected: "ファイルが空です" },
	])("explains $reason", ({ reason, expected }) => {
		expect(uploadRejectionMessage(reason)).toBe(expected);
	});
});

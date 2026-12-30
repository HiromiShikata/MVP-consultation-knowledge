import { describe, expect, it } from "vitest";
import { checkUploadFile, MAX_UPLOAD_FILE_BYTES } from "./uploadFile";

describe("checkUploadFile", () => {
	it.each([
		{
			name: "a wav file",
			fileName: "record.wav",
			size: 10,
			expected: { status: "accepted", extension: ".wav" },
		},
		{
			name: "an upper case m4a file",
			fileName: "RECORD.M4A",
			size: 10,
			expected: { status: "accepted", extension: ".m4a" },
		},
		{
			name: "an mp3 file",
			fileName: "a.mp3",
			size: 10,
			expected: { status: "accepted", extension: ".mp3" },
		},
		{
			name: "an mp4 file",
			fileName: "a.mp4",
			size: 10,
			expected: { status: "accepted", extension: ".mp4" },
		},
		{
			name: "a pdf file",
			fileName: "a.pdf",
			size: 10,
			expected: { status: "rejected", reason: "unsupportedFormat" },
		},
		{
			name: "a file without an extension",
			fileName: "record",
			size: 10,
			expected: { status: "rejected", reason: "unsupportedFormat" },
		},
		{
			name: "an empty file",
			fileName: "a.wav",
			size: 0,
			expected: { status: "rejected", reason: "empty" },
		},
		{
			name: "a file over 2 GiB",
			fileName: "a.wav",
			size: MAX_UPLOAD_FILE_BYTES + 1,
			expected: { status: "rejected", reason: "tooLarge" },
		},
	])("judges $name", ({ fileName, size, expected }) => {
		expect(checkUploadFile(fileName, size)).toEqual(expected);
	});
});

export type ReferenceDocumentContentType = "text/plain" | "text/markdown";

export const REFERENCE_DOCUMENT_FILE_ACCEPT = ".txt,.md,.pdf";

export function referenceDocumentContentTypeOf(
	fileName: string,
): ReferenceDocumentContentType | null {
	const lower = fileName.toLowerCase();
	if (lower.endsWith(".txt")) return "text/plain";
	if (lower.endsWith(".md")) return "text/markdown";
	return null;
}

export function isReferenceDocumentPdfFile(fileName: string): boolean {
	return fileName.toLowerCase().endsWith(".pdf");
}

export const REFERENCE_DOCUMENT_NAME_FROM_FILE_MAX = 100;

export function referenceDocumentNameFromFile(fileName: string): string {
	const withoutExtension = fileName.replace(/\.(txt|md|pdf)$/i, "");
	return Array.from(withoutExtension.trim())
		.slice(0, REFERENCE_DOCUMENT_NAME_FROM_FILE_MAX)
		.join("");
}

// The name follows the file until the user types a name of their own: a name
// empty or still equal to the previous file's derived name is replaced.
export function referenceDocumentNameAfterFileSelected(input: {
	currentName: string;
	previousFileName: string | null;
	fileName: string;
}): string {
	const previousDerivedName =
		input.previousFileName === null
			? null
			: referenceDocumentNameFromFile(input.previousFileName);
	if (input.currentName === "" || input.currentName === previousDerivedName)
		return referenceDocumentNameFromFile(input.fileName);
	return input.currentName;
}

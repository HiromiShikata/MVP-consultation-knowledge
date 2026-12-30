export const MAX_UPLOAD_FILE_BYTES = 2 * 1024 * 1024 * 1024;

const ACCEPTED_EXTENSIONS = [".wav", ".m4a", ".mp3", ".mp4"] as const;

export type UploadFileCheck =
	| { status: "accepted"; extension: string }
	| { status: "rejected"; reason: "unsupportedFormat" | "tooLarge" | "empty" };

export function checkUploadFile(
	fileName: string,
	sizeBytes: number,
): UploadFileCheck {
	const dot = fileName.lastIndexOf(".");
	const extension = dot === -1 ? "" : fileName.slice(dot).toLowerCase();
	if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(extension))
		return { status: "rejected", reason: "unsupportedFormat" };
	if (sizeBytes <= 0) return { status: "rejected", reason: "empty" };
	if (sizeBytes > MAX_UPLOAD_FILE_BYTES)
		return { status: "rejected", reason: "tooLarge" };
	return { status: "accepted", extension };
}

export type UploadPhase =
	| "loading"
	| "forbidden"
	| "notFound"
	| "consentMissing"
	| "notRecording"
	| "ready"
	| "selected"
	| "uploading"
	| "transcribing"
	| "done"
	| "failed";

export type UploadViewModel = {
	title: string;
	phase: UploadPhase;
	fileName: string | null;
	fileSizeText: string | null;
	progressPercent: number;
	progressText: string;
	errorMessage: string | null;
	consentHref: string;
	detailHref: string;
	onSelectFile: (file: File) => void;
	onCancel: () => void;
	onSubmit: () => void;
};

export function formatFileSize(bytes: number): string {
	if (bytes >= 1024 * 1024 * 1024)
		return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
	if (bytes >= 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
	return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function uploadRejectionMessage(
	reason: "unsupportedFormat" | "tooLarge" | "empty",
): string {
	if (reason === "unsupportedFormat")
		return "この形相談には対応していません（.wav、.m4a、.mp3、.mp4）";
	if (reason === "tooLarge") return "ファイルは 2 GB までです";
	return "ファイルが空です";
}

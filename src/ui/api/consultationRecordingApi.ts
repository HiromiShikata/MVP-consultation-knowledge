import {
	ApiError,
	apiRequest,
	errorCodeOf,
} from "../../adapter/repository/http/apiRequest";

export type ConsultationDetail = {
	id: string;
	title: string;
	status:
		| "registered"
		| "recording"
		| "transcribing"
		| "awaitingReview"
		| "confirmed"
		| "failed";
	failureCode:
		| "transcriptionUnavailable"
		| "aiUnavailable"
		| "recordingTimedOut"
		| null;
	participants: {
		id: string;
		displayName: string;
		position: number;
		consent: { decision: "pending" | "granted" | "declined" };
	}[];
	recording: {
		id: string;
		source: "live" | "upload";
		status: "recording" | "saved" | "failed" | "abandoned";
		startedAt: string;
		endedAt: string | null;
		durationMs: number | null;
	} | null;
	plannedMicrophone: "builtin" | "external";
	plannedCaptureSource: "fullScreen" | "window";
	capabilities: { canRecord: boolean; canReview: boolean };
};

export type PassageItem = {
	id: string;
	sequence: number;
	startMs: number;
	timeLabel: string;
	speaker: { kind: "participant" | "staff"; id: string; name: string } | null;
	maskedText: string;
};

export type PassageList = {
	items: PassageItem[];
	total: number;
	limit: number;
	offset: number;
};

export type RecordingStartBody =
	{ source: "live"; startedAt: string } | { source: "upload" };

export type TranscriptionStepsResult = {
	status:
		| "recording"
		| "transcribing"
		| "awaitingReview"
		| "confirmed"
		| "failed";
	processedChunks: number;
	remainingChunks: number;
	passageCount: number;
};

const toHex = (buffer: ArrayBuffer) =>
	Array.from(new Uint8Array(buffer), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
	return toHex(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
}

export const fetchConsultation = (consultationId: string) =>
	apiRequest<ConsultationDetail>(`/consultations/${consultationId}`);

export const startRecordingRequest = (
	consultationId: string,
	recordingId: string,
	body: RecordingStartBody,
) =>
	apiRequest<{ recordingId: string; status: string }>(
		`/consultations/${consultationId}/recordings/${recordingId}`,
		{
			method: "PUT",
			body: JSON.stringify(body),
		},
	);

export const finishRecordingRequest = (
	consultationId: string,
	recordingId: string,
	body: { endedAt: string } | Record<string, never>,
) =>
	apiRequest<{ status: string; chunkCount: number; durationMs: number }>(
		`/consultations/${consultationId}/recordings/${recordingId}/finish`,
		{ method: "POST", body: JSON.stringify(body) },
	);

export const runTranscriptionStepsRequest = (consultationId: string) =>
	apiRequest<TranscriptionStepsResult>(
		`/consultations/${consultationId}/transcription-steps`,
		{ method: "POST", body: "{}" },
	);

export const fetchPassages = (consultationId: string, offset: number) =>
	apiRequest<PassageList>(
		`/consultations/${consultationId}/passages?limit=100&offset=${offset}`,
	);

async function sendBinary<T>(
	path: string,
	method: "PUT",
	bytes: Uint8Array,
	headers: Record<string, string>,
): Promise<T> {
	const response = await fetch(`/api${path}`, {
		method,
		body: new Uint8Array(bytes),
		credentials: "same-origin",
		headers,
	});
	const body: unknown = await response.json().catch(() => null);
	if (!response.ok)
		throw new ApiError(response.status, errorCodeOf(body), body);
	return body as T;
}

export const sendAudioChunkRequest = async (
	consultationId: string,
	recordingId: string,
	sequence: number,
	bytes: Uint8Array,
) =>
	sendBinary<{ sequence: number; byteSize: number }>(
		`/consultations/${consultationId}/recordings/${recordingId}/audio-chunks/${sequence}`,
		"PUT",
		bytes,
		{ "content-type": "audio/wav", "x-chunk-sha256": await sha256Hex(bytes) },
	);

export const sendScreenCaptureRequest = (
	consultationId: string,
	recordingId: string,
	sequence: number,
	offsetMs: number,
	bytes: Uint8Array,
) =>
	sendBinary<{ sequence: number; offsetMs: number }>(
		`/consultations/${consultationId}/recordings/${recordingId}/screen-captures/${sequence}`,
		"PUT",
		bytes,
		{ "content-type": "image/jpeg", "x-offset-ms": String(offsetMs) },
	);

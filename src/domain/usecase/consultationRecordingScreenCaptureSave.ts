import type { Clock } from "./adapter-interface/repository";
import { MAX_SCREEN_CAPTURE_BYTES } from "./consultationRecordingAudio";
import {
	findVisibleConsultation,
	type ConsultationRecordingCaller,
	type ConsultationRecordingPorts,
} from "./consultationRecordingPorts";
import { bytesEqual } from "./consultationRecordingBytes";

export type ScreenCaptureSaveInput = {
	consultationId: string;
	recordingId: string;
	sequence: number;
	offsetMs: number;
	bytes: Uint8Array;
};

export type ScreenCaptureSaveResult =
	| { status: "created" | "unchanged"; sequence: number; offsetMs: number }
	| { status: "notFound" }
	| { status: "stateConflict" }
	| { status: "unsupportedSource" }
	| { status: "invalidRequest" }
	| { status: "payloadTooLarge" }
	| { status: "chunkConflict" }
	| { status: "captureOffsetConflict" };

export const screenCaptureObjectKey = (
	tenantId: string,
	consultationId: string,
	recordingId: string,
	sequence: number,
) =>
	`tenants/${tenantId}/consultations/${consultationId}/recordings/${recordingId}/screen/${sequence}.jpg`;

export async function saveConsultationScreenCapture(
	ports: ConsultationRecordingPorts,
	clock: Clock,
	caller: ConsultationRecordingCaller,
	input: ScreenCaptureSaveInput,
): Promise<ScreenCaptureSaveResult> {
	const now = clock.nowIso();
	const consultation = await findVisibleConsultation(
		ports,
		caller,
		input.consultationId,
		now,
	);
	if (!consultation) return { status: "notFound" };

	const recording = await ports.recordings.findById(
		consultation.id,
		input.recordingId,
	);
	if (recording?.status !== "recording") return { status: "stateConflict" };
	if (recording.source !== "live") return { status: "unsupportedSource" };

	if (!Number.isInteger(input.sequence) || input.sequence < 1)
		return { status: "invalidRequest" };
	if (!Number.isInteger(input.offsetMs) || input.offsetMs < 0)
		return { status: "invalidRequest" };
	if (input.bytes.byteLength < 1) return { status: "invalidRequest" };
	if (input.bytes.byteLength > MAX_SCREEN_CAPTURE_BYTES)
		return { status: "payloadTooLarge" };

	const same = await ports.screenCaptures.find(recording.id, input.sequence);
	if (same) {
		if (same.offsetMs !== input.offsetMs) return { status: "chunkConflict" };
		const stored = await ports.objects.get(same.objectKey);
		return stored !== null && bytesEqual(stored, input.bytes)
			? {
					status: "unchanged",
					sequence: same.sequence,
					offsetMs: same.offsetMs,
				}
			: { status: "chunkConflict" };
	}

	const atOffset = await ports.screenCaptures.findAtOrBefore(
		recording.id,
		input.offsetMs,
	);
	if (atOffset && atOffset.offsetMs === input.offsetMs)
		return { status: "captureOffsetConflict" };

	const objectKey = screenCaptureObjectKey(
		caller.tenantId,
		consultation.id,
		recording.id,
		input.sequence,
	);
	await ports.objects.put(objectKey, input.bytes, "image/jpeg");
	await ports.screenCaptures.upsert({
		recordingId: recording.id,
		sequence: input.sequence,
		offsetMs: input.offsetMs,
		byteSize: input.bytes.byteLength,
		objectKey,
	});
	return {
		status: "created",
		sequence: input.sequence,
		offsetMs: input.offsetMs,
	};
}

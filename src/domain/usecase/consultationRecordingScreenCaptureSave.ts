import type { Clock } from "./adapter-interface/repository";
import {
	MAX_SCREEN_CAPTURES_PER_RECORDING,
	MAX_SCREEN_CAPTURE_BYTES,
	MAX_SCREEN_CAPTURE_TOTAL_BYTES,
} from "./consultationRecordingAudio";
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
	| { status: "captureOffsetConflict" }
	| { status: "captureLimitExceeded" };

const SCREEN_CAPTURE_LIMITS = {
	maxCount: MAX_SCREEN_CAPTURES_PER_RECORDING,
	maxTotalBytes: MAX_SCREEN_CAPTURE_TOTAL_BYTES,
};

export const screenCaptureObjectKey = (
	tenantId: string,
	consultationId: string,
	recordingId: string,
	sequence: number,
	attemptId: string,
) =>
	`tenants/${tenantId}/consultations/${consultationId}/recordings/${recordingId}/screen/${sequence}-${attemptId}.jpg`;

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

	const stored = await ports.screenCaptures.listByRecording(recording.id);
	const storedBytes = stored.reduce((sum, row) => sum + row.byteSize, 0);
	if (
		stored.length >= SCREEN_CAPTURE_LIMITS.maxCount ||
		storedBytes + input.bytes.byteLength > SCREEN_CAPTURE_LIMITS.maxTotalBytes
	)
		return { status: "captureLimitExceeded" };

	const objectKey = screenCaptureObjectKey(
		caller.tenantId,
		consultation.id,
		recording.id,
		input.sequence,
		crypto.randomUUID(),
	);
	await ports.objects.put(objectKey, input.bytes, "image/jpeg");
	const inserted = await ports.screenCaptures.insertWithinLimits(
		{
			recordingId: recording.id,
			sequence: input.sequence,
			offsetMs: input.offsetMs,
			byteSize: input.bytes.byteLength,
			objectKey,
		},
		SCREEN_CAPTURE_LIMITS,
	);
	if (!inserted) {
		await ports.objects.delete(objectKey);
		const taken = await ports.screenCaptures.find(recording.id, input.sequence);
		return taken
			? { status: "chunkConflict" }
			: { status: "captureLimitExceeded" };
	}
	return {
		status: "created",
		sequence: input.sequence,
		offsetMs: input.offsetMs,
	};
}

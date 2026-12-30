import type { Clock } from "./adapter-interface/repository";
import {
	WAV_CHUNK_MAX_BYTES,
	MAX_CHUNK_SEQUENCE,
	MAX_UPLOAD_BYTES,
	inspectWavChunk,
} from "./consultationRecordingAudio";
import {
	checkConsentComplete,
	findVisibleConsultation,
	type ConsultationRecordingCaller,
	type ConsultationRecordingPorts,
} from "./consultationRecordingPorts";

export type AudioChunkSaveInput = {
	consultationId: string;
	recordingId: string;
	sequence: number;
	bytes: Uint8Array;
	declaredSha256: string;
	bodySha256: string;
};

export type AudioChunkSaveResult =
	| { status: "created" | "unchanged"; sequence: number; byteSize: number }
	| { status: "notFound" }
	| { status: "stateConflict" }
	| { status: "consentIncomplete" }
	| { status: "invalidRequest" }
	| { status: "payloadTooLarge" }
	| { status: "checksumMismatch" }
	| { status: "invalidAudio" }
	| { status: "chunkConflict" };

export const audioChunkObjectKey = (
	tenantId: string,
	consultationId: string,
	recordingId: string,
	sequence: number,
	sha256: string,
) =>
	`tenants/${tenantId}/consultations/${consultationId}/recordings/${recordingId}/audio/${sequence}/${sha256}.wav`;

export async function saveConsultationAudioChunk(
	ports: ConsultationRecordingPorts,
	clock: Clock,
	caller: ConsultationRecordingCaller,
	input: AudioChunkSaveInput,
): Promise<AudioChunkSaveResult> {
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

	const consent = await checkConsentComplete(ports, consultation.id);
	if (!consent.complete) return { status: "consentIncomplete" };

	if (
		!Number.isInteger(input.sequence) ||
		input.sequence < 1 ||
		input.sequence > MAX_CHUNK_SEQUENCE
	)
		return { status: "invalidRequest" };
	if (input.bytes.byteLength > WAV_CHUNK_MAX_BYTES)
		return { status: "payloadTooLarge" };
	if (input.declaredSha256 !== input.bodySha256)
		return { status: "checksumMismatch" };

	const inspection = inspectWavChunk(input.bytes);
	if (inspection.status === "invalid") return { status: "invalidAudio" };

	const stored = await ports.chunks.listByRecording(recording.id);
	if (recording.source === "upload") {
		const otherBytes = stored
			.filter((chunk) => chunk.sequence !== input.sequence)
			.reduce((total, chunk) => total + chunk.byteSize, 0);
		if (otherBytes + input.bytes.byteLength > MAX_UPLOAD_BYTES)
			return { status: "payloadTooLarge" };
	}

	const same = stored.find((chunk) => chunk.sequence === input.sequence);
	if (same)
		return same.sha256 === input.bodySha256
			? {
					status: "unchanged",
					sequence: same.sequence,
					byteSize: same.byteSize,
				}
			: { status: "chunkConflict" };

	const objectKey = audioChunkObjectKey(
		caller.tenantId,
		consultation.id,
		recording.id,
		input.sequence,
		input.bodySha256,
	);
	const claimed = await ports.chunks.claim({
		recordingId: recording.id,
		sequence: input.sequence,
		byteSize: input.bytes.byteLength,
		sha256: input.bodySha256,
		objectKey,
		transcribedAt: null,
	});
	if (!claimed) {
		const winner = await ports.chunks.find(recording.id, input.sequence);
		return winner?.sha256 === input.bodySha256
			? {
					status: "unchanged",
					sequence: winner.sequence,
					byteSize: winner.byteSize,
				}
			: { status: "chunkConflict" };
	}
	try {
		await ports.objects.put(objectKey, input.bytes, "audio/wav");
	} catch (error) {
		await ports.chunks.release(recording.id, input.sequence);
		throw error;
	}
	await ports.recordings.update({ ...recording, lastReceivedAt: now });
	return {
		status: "created",
		sequence: input.sequence,
		byteSize: input.bytes.byteLength,
	};
}

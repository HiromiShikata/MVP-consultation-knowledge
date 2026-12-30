import { judgeConsultationStatusChange } from "../consultation/consultationStatus";
import type { Clock } from "./adapter-interface/repository";
import {
	WAV_CHUNK_MAX_BYTES,
	recordingDurationMs,
} from "./consultationRecordingAudio";
import {
	consultationStateOf,
	findVisibleConsultation,
	type ConsultationRecordingCaller,
	type ConsultationRecordingPorts,
} from "./consultationRecordingPorts";

export type RecordingFinishInput = {
	consultationId: string;
	recordingId: string;
	endedAtIso: string | null;
};

export type RecordingFinishResult =
	| { status: "transcribing"; chunkCount: number; durationMs: number }
	| { status: "notFound" }
	| { status: "stateConflict" }
	| { status: "invalidRequest" }
	| { status: "sequenceGap"; missingSequences: number[] }
	| { status: "invalidChunkSequence" }
	| { status: "invalidAudio" };

const MAX_LISTED_MISSING = 50;

export async function finishConsultationRecording(
	ports: ConsultationRecordingPorts,
	clock: Clock,
	caller: ConsultationRecordingCaller,
	input: RecordingFinishInput,
): Promise<RecordingFinishResult> {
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
	if (!recording) return { status: "stateConflict" };

	const chunks = await ports.chunks.listByRecording(recording.id);
	const sequences = new Set(chunks.map((chunk) => chunk.sequence));
	const chunkCount = Math.max(0, ...sequences);

	if (recording.status === "saved") {
		if (recording.durationMs === null) return { status: "stateConflict" };
		return {
			status: "transcribing",
			chunkCount,
			durationMs: recording.durationMs,
		};
	}
	if (recording.status !== "recording") return { status: "stateConflict" };

	const missingSequences: number[] = [];
	for (let sequence = 1; sequence <= Math.max(chunkCount, 1); sequence += 1)
		if (
			!sequences.has(sequence) &&
			missingSequences.length < MAX_LISTED_MISSING
		)
			missingSequences.push(sequence);
	if (chunkCount === 0 || missingSequences.length > 0)
		return { status: "sequenceGap", missingSequences };

	const bySequence = new Map(chunks.map((chunk) => [chunk.sequence, chunk]));
	for (let sequence = 1; sequence < chunkCount; sequence += 1)
		if (bySequence.get(sequence)?.byteSize !== WAV_CHUNK_MAX_BYTES)
			return { status: "invalidChunkSequence" };
	const last = bySequence.get(chunkCount);
	if (!last) return { status: "invalidChunkSequence" };

	const durationMs = recordingDurationMs(chunkCount, last.byteSize);
	if (durationMs < 1) return { status: "invalidAudio" };

	const endedAtIso = recording.source === "live" ? input.endedAtIso : now;
	if (endedAtIso === null) return { status: "invalidRequest" };
	if (Date.parse(endedAtIso) < Date.parse(recording.startedAt))
		return { status: "invalidRequest" };

	const current = consultationStateOf(consultation);
	if (current === null) return { status: "stateConflict" };
	const judgement = judgeConsultationStatusChange(current, {
		status: "transcribing",
		failureCode: null,
	});
	if (judgement.outcome !== "allowed") return { status: "stateConflict" };

	await ports.recordings.update({
		...recording,
		status: "saved",
		endedAt: endedAtIso,
		durationMs,
		lastReceivedAt: now,
	});
	await ports.consultations.updateStatus(caller.tenantId, consultation.id, {
		status: "transcribing",
	});
	return { status: "transcribing", chunkCount, durationMs };
}

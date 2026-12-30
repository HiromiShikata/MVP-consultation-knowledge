import type { Clock } from "./adapter-interface/repository";
import {
	findVisibleConsultation,
	type ConsultationRecordingCaller,
	type ConsultationRecordingPorts,
} from "./consultationRecordingPorts";

export type MediaReadInput = {
	consultationId: string;
	recordingId: string;
	sequence: number;
};

export type MediaReadResult =
	{ status: "ok"; bytes: Uint8Array } | { status: "notFound" };

export async function readConsultationAudioChunk(
	ports: ConsultationRecordingPorts,
	clock: Clock,
	caller: ConsultationRecordingCaller,
	input: MediaReadInput,
): Promise<MediaReadResult> {
	const consultation = await findVisibleConsultation(
		ports,
		caller,
		input.consultationId,
		clock.nowIso(),
	);
	if (!consultation) return { status: "notFound" };
	const recording = await ports.recordings.findById(
		consultation.id,
		input.recordingId,
	);
	if (!recording) return { status: "notFound" };
	const chunk = await ports.chunks.find(recording.id, input.sequence);
	if (!chunk) return { status: "notFound" };
	const bytes = await ports.objects.get(chunk.objectKey);
	return bytes === null ? { status: "notFound" } : { status: "ok", bytes };
}

export type ScreenCaptureListResult =
	| { status: "notFound" }
	| { status: "ok"; items: { sequence: number; offsetMs: number }[] };

export async function listConsultationScreenCaptures(
	ports: ConsultationRecordingPorts,
	clock: Clock,
	caller: ConsultationRecordingCaller,
	input: { consultationId: string; recordingId: string },
): Promise<ScreenCaptureListResult> {
	const consultation = await findVisibleConsultation(
		ports,
		caller,
		input.consultationId,
		clock.nowIso(),
	);
	if (!consultation) return { status: "notFound" };
	const recording = await ports.recordings.findById(
		consultation.id,
		input.recordingId,
	);
	if (!recording) return { status: "notFound" };
	const captures = await ports.screenCaptures.listByRecording(recording.id);
	return {
		status: "ok",
		items: captures.map((capture) => ({
			sequence: capture.sequence,
			offsetMs: capture.offsetMs,
		})),
	};
}

export async function readConsultationScreenCapture(
	ports: ConsultationRecordingPorts,
	clock: Clock,
	caller: ConsultationRecordingCaller,
	input: MediaReadInput,
): Promise<MediaReadResult> {
	const consultation = await findVisibleConsultation(
		ports,
		caller,
		input.consultationId,
		clock.nowIso(),
	);
	if (!consultation) return { status: "notFound" };
	const recording = await ports.recordings.findById(
		consultation.id,
		input.recordingId,
	);
	if (!recording) return { status: "notFound" };
	const capture = await ports.screenCaptures.find(recording.id, input.sequence);
	if (!capture) return { status: "notFound" };
	const bytes = await ports.objects.get(capture.objectKey);
	return bytes === null ? { status: "notFound" } : { status: "ok", bytes };
}

import { judgeConsultationStatusChange } from "../consultation/consultationStatus";
import type {
	ConsultationRecording,
	RecordingSource,
} from "../consultation/types";
import type { Clock } from "./adapter-interface/repository";
import {
	checkConsentComplete,
	consultationStateOf,
	findVisibleConsultation,
	type ConsultationRecordingCaller,
	type ConsultationRecordingPorts,
} from "./consultationRecordingPorts";

export type RecordingStartInput = {
	consultationId: string;
	recordingId: string;
	source: RecordingSource;
	startedAtIso: string | null;
};

export type RecordingStartResult =
	| { status: "created"; recording: ConsultationRecording }
	| { status: "existing"; recording: ConsultationRecording }
	| { status: "notFound" }
	| { status: "stateConflict" }
	| { status: "consentIncomplete" };

export async function startConsultationRecording(
	ports: ConsultationRecordingPorts,
	clock: Clock,
	caller: ConsultationRecordingCaller,
	input: RecordingStartInput,
): Promise<RecordingStartResult> {
	const now = clock.nowIso();
	const consultation = await findVisibleConsultation(
		ports,
		caller,
		input.consultationId,
		now,
	);
	if (!consultation) return { status: "notFound" };

	const existing = await ports.recordings.findById(
		consultation.id,
		input.recordingId,
	);
	if (existing)
		return existing.source === input.source
			? { status: "existing", recording: existing }
			: { status: "stateConflict" };

	const current = consultationStateOf(consultation);
	if (current === null || current.status !== "registered")
		return { status: "stateConflict" };
	const judgement = judgeConsultationStatusChange(current, {
		status: "recording",
		failureCode: null,
	});
	if (judgement.outcome !== "allowed") return { status: "stateConflict" };

	const active = await ports.recordings.findActive(consultation.id);
	if (active) return { status: "stateConflict" };

	const consent = await checkConsentComplete(ports, consultation.id);
	if (!consent.complete) return { status: "consentIncomplete" };

	const live = input.source === "live";
	const recording: ConsultationRecording = {
		id: input.recordingId,
		consultationId: consultation.id,
		source: input.source,
		status: "recording",
		microphone: live ? consultation.plannedMicrophone : null,
		captureSource: live ? consultation.plannedCaptureSource : null,
		startedAt: live && input.startedAtIso !== null ? input.startedAtIso : now,
		lastReceivedAt: now,
		endedAt: null,
		durationMs: null,
	};
	await ports.recordings.insert(recording);
	await ports.consultations.updateStatus(caller.tenantId, consultation.id, {
		status: "recording",
	});
	return { status: "created", recording };
}

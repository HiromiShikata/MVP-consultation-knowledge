import type {
	Consultation,
	ConsultationParticipant,
	ConsultationPassage,
	ConsultationPassageMask,
	ConsultationRecording,
	ConsultationSummary,
} from "../../consultation/types";

export const TENANT_ID = "tenant-1";
export const CONSULTATION_ID = "consultation-1";
export const REVIEWER_ID = "user-reviewer";
export const NOW_ISO = "2026-12-29T01:00:00.000Z";

export function consultationOf(
	overrides: Partial<Consultation> = {},
): Consultation {
	return {
		id: CONSULTATION_ID,
		tenantId: TENANT_ID,
		organizationId: "org-1",
		assigneeUserId: "user-recorder",
		title: "領収書紛失とメール請求書の保存",
		scheduledAt: "2026-12-20T01:00:00.000Z",
		plannedMicrophone: "builtin",
		plannedCaptureSource: "fullScreen",
		status: "awaitingReview",
		failureCode: null,
		createdByUserId: "user-recorder",
		createdAt: "2026-12-20T00:00:00.000Z",
		retentionUntilAt: "2029-12-20T00:00:00.000Z",
		confirmedAt: null,
		confirmedByUserId: null,
		purgedAt: null,
		...overrides,
	};
}

export function participantOf(id: string): ConsultationParticipant {
	return {
		id,
		consultationId: CONSULTATION_ID,
		displayName: `同CSV列者 ${id}`,
		position: 1,
	};
}

export function passageOf(
	overrides: Partial<ConsultationPassage> & { id: string },
): ConsultationPassage {
	return {
		consultationId: CONSULTATION_ID,
		recordingId: "recording-1",
		sequence: 1,
		startMs: 18 * 60_000 + 42_000,
		endMs: 18 * 60_000 + 50_000,
		text: "北川です",
		maskedText: "北川です",
		speaker: null,
		expertNote: null,
		...overrides,
	};
}

export function maskOf(
	overrides: Partial<ConsultationPassageMask> & { id: string },
): ConsultationPassageMask {
	return {
		passageId: "passage-1",
		startChar: 0,
		endChar: 2,
		kind: "personName",
		source: "ai",
		decision: "accepted",
		...overrides,
	};
}

export function summaryOf(
	overrides: Partial<ConsultationSummary> = {},
): ConsultationSummary {
	return {
		consultationId: CONSULTATION_ID,
		desireText: "白い勤怠設定",
		decisionText: "代替の部材で対応",
		decisionReasonText: "",
		nextActionText: "",
		source: "ai",
		updatedByUserId: null,
		updatedAt: "2026-12-20T02:00:00.000Z",
		...overrides,
	};
}

export function recordingOf(
	overrides: Partial<ConsultationRecording> = {},
): ConsultationRecording {
	return {
		id: "recording-1",
		consultationId: CONSULTATION_ID,
		source: "live",
		status: "saved",
		microphone: "builtin",
		captureSource: "fullScreen",
		startedAt: "2026-12-20T01:00:00.000Z",
		lastReceivedAt: "2026-12-20T01:40:00.000Z",
		endedAt: "2026-12-20T01:42:00.000Z",
		durationMs: 42_000,
		...overrides,
	};
}

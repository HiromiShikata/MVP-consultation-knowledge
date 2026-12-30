import type {
	CaptureSource,
	Consultation,
	ConsultationConsent,
	ConsultationParticipant,
	ConsultationRecording,
	ConsultationStatus,
	ConsultationFailureCode,
	ConsultationSummary,
	Microphone,
	ReferenceDocument,
} from "../consultation/types";
import type { ConsultationPassageCounts } from "./consultationManagementPorts";

export type ConsentView =
	| { decision: "pending"; decidedAt: null; decidedByUserId: null }
	| {
			decision: "granted" | "declined";
			decidedAt: string;
			decidedByUserId: string;
	  };

export type ConsultationDetail = {
	id: string;
	title: string;
	scheduledAt: string;
	status: ConsultationStatus;
	failureCode: ConsultationFailureCode | null;
	assignee: { id: string; name: string };
	organization: { id: string; name: string };
	plannedMicrophone: Microphone;
	plannedCaptureSource: CaptureSource;
	referenceDocuments: { id: string; name: string }[];
	participants: {
		id: string;
		displayName: string;
		position: number;
		consent: ConsentView;
	}[];
	recording: {
		id: string;
		source: ConsultationRecording["source"];
		status: ConsultationRecording["status"];
		startedAt: string;
		endedAt: string | null;
		durationMs: number | null;
	} | null;
	summary: {
		desireText: string;
		decisionText: string;
		decisionReasonText: string;
		nextActionText: string;
		source: ConsultationSummary["source"];
		updatedAt: string;
	} | null;
	counts: {
		passages: number;
		passagesWithoutSpeaker: number | null;
		proposedMasks: number | null;
	};
	confirmedAt: string | null;
	retentionUntilAt: string;
	capabilities: { canRecord: boolean; canReview: boolean };
};

export function consentViewOf(
	participantId: string,
	consents: ConsultationConsent[],
): ConsentView {
	const consent = consents.find((row) => row.participantId === participantId);
	if (!consent)
		return { decision: "pending", decidedAt: null, decidedByUserId: null };
	return {
		decision: consent.decision,
		decidedAt: consent.decidedAt,
		decidedByUserId: consent.decidedByUserId,
	};
}

export function ConsultationDetailOf(input: {
	consultation: Consultation;
	assigneeName: string;
	organizationName: string;
	referenceDocuments: ReferenceDocument[];
	participants: ConsultationParticipant[];
	consents: ConsultationConsent[];
	recording: ConsultationRecording | null;
	summary: ConsultationSummary | null;
	passageCounts: ConsultationPassageCounts;
	capabilities: { canRecord: boolean; canReview: boolean };
}): ConsultationDetail {
	const { consultation: c } = input;
	return {
		id: c.id,
		title: c.title,
		scheduledAt: c.scheduledAt,
		status: c.status,
		failureCode: c.failureCode,
		assignee: { id: c.assigneeUserId, name: input.assigneeName },
		organization: { id: c.organizationId, name: input.organizationName },
		plannedMicrophone: c.plannedMicrophone,
		plannedCaptureSource: c.plannedCaptureSource,
		referenceDocuments: input.referenceDocuments.map((document) => ({
			id: document.id,
			name: document.name,
		})),
		participants: input.participants.map((participant) => ({
			id: participant.id,
			displayName: participant.displayName,
			position: participant.position,
			consent: consentViewOf(participant.id, input.consents),
		})),
		recording: input.recording && {
			id: input.recording.id,
			source: input.recording.source,
			status: input.recording.status,
			startedAt: input.recording.startedAt,
			endedAt: input.recording.endedAt,
			durationMs: input.recording.durationMs,
		},
		summary: input.summary && {
			desireText: input.summary.desireText,
			decisionText: input.summary.decisionText,
			decisionReasonText: input.summary.decisionReasonText,
			nextActionText: input.summary.nextActionText,
			source: input.summary.source,
			updatedAt: input.summary.updatedAt,
		},
		counts: {
			passages: input.passageCounts.passages,
			passagesWithoutSpeaker: input.capabilities.canReview
				? input.passageCounts.passagesWithoutSpeaker
				: null,
			proposedMasks: input.capabilities.canReview
				? input.passageCounts.proposedMasks
				: null,
		},
		confirmedAt: c.confirmedAt,
		retentionUntilAt: c.retentionUntilAt,
		capabilities: input.capabilities,
	};
}

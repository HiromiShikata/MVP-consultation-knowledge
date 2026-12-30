import type {
	ConsultationStatus,
	ConsultationFailureCode,
} from "../../consultations/domain/consultationListItem";
import type { ParticipantConsentView } from "./consentProgress";

export type ConsultationDetailView = {
	id: string;
	title: string;
	scheduledAt: string;
	status: ConsultationStatus;
	failureCode: ConsultationFailureCode | null;
	assignee: { id: string; name: string };
	organization: { id: string; name: string };
	participants: ParticipantConsentView[];
	capabilities: { canRecord: boolean; canReview: boolean };
};

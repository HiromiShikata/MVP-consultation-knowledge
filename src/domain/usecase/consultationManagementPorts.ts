import type {
	Consultation,
	ConsultationConsent,
	ConsultationParticipant,
	ConsultationRecording,
	ConsultationStatus,
	ConsultationSummary,
	ConsultationFailureCode,
	PrivacyNoticeVersion,
	QuestionAnswer,
	ReferenceDocument,
} from "../consultation/types";
import type { ConsultationListRow } from "./consultationList";

export type ConsultationObjectKeys = {
	consultationId: string;
	objectKeys: string[];
};

export type StaleRecording = {
	tenantId: string;
	consultationId: string;
	recording: ConsultationRecording;
};

export type ConsultationPassageCounts = {
	passages: number;
	passagesWithoutSpeaker: number;
	proposedMasks: number;
};

export type RecentQuestion = {
	id: string;
	text: string;
	askedAt: string;
	status: QuestionAnswer["status"] | null;
};

export type ConsultationStatusPatch = Partial<{
	status: ConsultationStatus;
	failureCode: ConsultationFailureCode | null;
	confirmedAt: string | null;
	confirmedByUserId: string | null;
}>;

export interface ConsultationManagementRepositories {
	tenants: {
		findById(
			id: string,
		): Promise<{ id: string; consultationRetentionDays: number } | null>;
	};
	privacyNotices: {
		findLatest(tenantId: string): Promise<PrivacyNoticeVersion | null>;
		findById(id: string): Promise<PrivacyNoticeVersion | null>;
	};
	consultations: {
		findById(tenantId: string, id: string): Promise<Consultation | null>;
		insert(row: Consultation, referenceDocumentIds: string[]): Promise<void>;
		updateStatus(
			tenantId: string,
			id: string,
			patch: ConsultationStatusPatch,
		): Promise<void>;
		purgeByIds(
			tenantId: string,
			consultationIds: string[],
			purgedAtIso: string,
		): Promise<void>;
		listRowsByTenant(tenantId: string): Promise<ConsultationListRow[]>;
		listExpiredObjectKeys(
			tenantId: string,
			nowIso: string,
		): Promise<ConsultationObjectKeys[]>;
		countPassages(consultationId: string): Promise<ConsultationPassageCounts>;
	};
	participants: {
		listByConsultation(
			consultationId: string,
		): Promise<ConsultationParticipant[]>;
		findById(
			consultationId: string,
			participantId: string,
		): Promise<ConsultationParticipant | null>;
		insert(rows: ConsultationParticipant[]): Promise<void>;
		delete(consultationId: string, participantId: string): Promise<void>;
	};
	consents: {
		listByConsultation(consultationId: string): Promise<ConsultationConsent[]>;
		upsert(row: ConsultationConsent): Promise<void>;
	};
	recordings: {
		findActive(consultationId: string): Promise<ConsultationRecording | null>;
		update(row: ConsultationRecording): Promise<void>;
		listStaleRecording(cutoffIso: string): Promise<StaleRecording[]>;
	};
	summaries: {
		find(consultationId: string): Promise<ConsultationSummary | null>;
	};
	referenceDocuments: {
		findById(tenantId: string, id: string): Promise<ReferenceDocument | null>;
		listByConsultation(consultationId: string): Promise<ReferenceDocument[]>;
		listByTenant(tenantId: string): Promise<ReferenceDocument[]>;
	};
	questions: {
		listRecentByUser(
			tenantId: string,
			userId: string,
			limit: number,
		): Promise<RecentQuestion[]>;
	};
}

import type { EvidenceConflict } from "../consultation/evidenceConflict";
import type { EvidenceTrustSource } from "../consultation/evidenceTrust";
import type { Organization } from "../entity/Organization";
import type {
	AnswerCitation,
	AnswerStatus,
	Question,
	QuestionAnswer,
} from "../consultation/types";
import type { OrganizationViewScope } from "../consultation/consultationVisibility";
import type { ConsultationAi } from "./consultationPorts";
import type { Clock } from "./adapter-interface/repository";
import type { TenantMonthlyUsageGate } from "./tenantMonthlyUsageLimit";

export type EvidenceCandidate = {
	trustSource?: EvidenceTrustSource;
	similarity?: number;
} & (
	| {
			kind: "consultationPassage";
			passageId: string;
			consultationId: string;
			consultationTitle: string;
			organizationId: string;
			assigneeUserId: string;
			/** The consultation's ID: the parent of the passage. */
			parentId: string;
			/** The consultation's scheduled date and time (ISO 8601, UTC). */
			recordedAt: string;
			text: string;
			vector?: number[];
	  }
	| {
			kind: "referenceDocumentPassage";
			passageId: string;
			referenceDocumentId: string;
			name: string;
			organizationId: string;
			sharedToChildOrganizations: boolean;
			/** The reference document's ID: the parent of the passage. */
			parentId: string;
			/** The reference document's registration date and time (ISO 8601, UTC). */
			recordedAt: string;
			text: string;
			vector?: number[];
	  }
);

export type ConsultationPassageSource = {
	passageId: string;
	consultationId: string;
	consultationTitle: string;
	organizationId: string;
	assigneeUserId: string;
	startMs: number;
	speakerName: string | null;
	speakerDepartment?: string | null;
	speakerPosition?: string | null;
	experienceYears?: number | null;
	addresseeName?: string | null;
	recordedAt?: string | null;
	confirmedByName?: string | null;
	confirmedAt?: string | null;
	trustSource?: EvidenceTrustSource;
	quote: string;
	screenCapture: {
		recordingId: string;
		sequence: number;
		offsetMs: number;
	} | null;
};

export type ReferencePassageSource = {
	passageId: string;
	referenceDocumentId: string;
	name: string;
	organizationId: string;
	sharedToChildOrganizations: boolean;
	sequence: number;
	version?: string | null;
	issuingDepartment?: string | null;
	lastUpdatedAt?: string | null;
	url?: string | null;
	heading?: string | null;
	trustSource?: EvidenceTrustSource;
	quote: string;
};

export type CitationRef = {
	kind: AnswerCitation["kind"];
	passageId: string;
};

export type CitationSources = {
	consultationPassages: ReadonlyMap<string, ConsultationPassageSource>;
	referencePassages: ReadonlyMap<string, ReferencePassageSource>;
};

export type StoredQuestionAnswer = {
	answer: QuestionAnswer;
	citations: AnswerCitation[];
	conflicts?: EvidenceConflict[];
};

export type QuestionListRow = {
	question: Question;
	answerStatus: AnswerStatus | null;
	answerText: string | null;
};

export type QuestionAiUsageRecord = {
	id: string;
	tenantId: string;
	operation: "embedding" | "answer";
	modelId: string;
	questionId: string;
	inputUnits: number;
	outputUnits: number;
	createdAt: string;
};

export type QuestionCaller = {
	tenantId: string;
	userId: string;
	askScope: OrganizationViewScope;
	documentScope?: OrganizationViewScope;
	canViewScreenCaptures: boolean;
	minimumExperienceYears?: number;
	organizations: Organization[];
};

export type QuestionPorts = {
	ai: ConsultationAi;
	clock: Clock;
	newId: () => string;
	tenantUsage?: TenantMonthlyUsageGate;
	questions: {
		findById(tenantId: string, id: string): Promise<Question | null>;
		listByAsker(
			tenantId: string,
			askedByUserId: string,
			limit: number,
			offset: number,
		): Promise<{ items: QuestionListRow[]; total: number }>;
		findAnswer(questionId: string): Promise<StoredQuestionAnswer | null>;
		/** Ids without a stored answer are absent from the map. */
		findAnswers(
			questionIds: readonly string[],
		): Promise<Map<string, StoredQuestionAnswer>>;
		insertWithAnswer(
			question: Question,
			answer: QuestionAnswer,
			citations: AnswerCitation[],
			usage: QuestionAiUsageRecord[],
			conflicts?: EvidenceConflict[],
		): Promise<void>;
	};
	evidence: {
		listCandidates(tenantId: string): Promise<EvidenceCandidate[]>;
		/**
		 * Candidates the caller may be shown, found for the question vector. The
		 * result is a superset of the visible candidates; the caller applies the
		 * exact visibility rule to it.
		 */
		searchCandidates(
			tenantId: string,
			caller: QuestionCaller,
			queryVector: number[],
		): Promise<EvidenceCandidate[]>;
		findConsultationPassage(
			tenantId: string,
			passageId: string,
		): Promise<ConsultationPassageSource | null>;
		findReferencePassage(
			tenantId: string,
			passageId: string,
		): Promise<ReferencePassageSource | null>;
		/** Passages that are missing or purged are absent from the maps. */
		findCitationSources(
			tenantId: string,
			citations: readonly CitationRef[],
		): Promise<CitationSources>;
	};
};

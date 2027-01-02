import type {
	AnswerCitation,
	Consultation,
	ConsultationConsent,
	ConsultationParticipant,
	ConsultationPassage,
	ConsultationPassageMask,
	ConsultationRecording,
	ConsultationRecordingChunk,
	ConsultationScreenCapture,
	ConsultationSummary,
	MaskDecision,
	MaskKind,
	PrivacyNoticeVersion,
	Question,
	QuestionAnswer,
	ReferenceDocument,
	ReferenceDocumentPassage,
	SpeakerRef,
} from "../consultation/types";

export type ScreenCaptureLimits = {
	maxCount: number;
	maxTotalBytes: number;
};

export type AiFailure = {
	status: "failed";
	reason: "unavailable" | "inputRejected" | "dailyLimit";
};

export type AudioWindow = {
	sequence: number;
	startMs: number;
	wav: Uint8Array;
};
export type TranscriptSegment = {
	startMs: number;
	endMs: number;
	text: string;
};

export type TranscribeResult =
	{ status: "ok"; segments: TranscriptSegment[] } | AiFailure;

export type MaskCandidate = {
	passageId: string;
	startChar: number;
	endChar: number;
	kind: MaskKind;
};

export type MaskProposalResult =
	{ status: "ok"; candidates: MaskCandidate[] } | AiFailure;

export type SummaryResult =
	| {
			status: "ok";
			desireText: string;
			decisionText: string;
			decisionReasonText: string;
			nextActionText: string;
	  }
	| AiFailure;

export type EmbeddingResult =
	{ status: "ok"; modelId: string; vectors: number[][] } | AiFailure;

export type AnswerEvidence = {
	id: string;
	kind: "consultationPassage" | "referenceDocumentPassage";
	text: string;
	/** Document name or speaker label supplied from the visible source. */
	sourceName?: string | null;
	trustLevel?: "high" | "medium" | "low";
};

export type AnswerResult =
	| {
			status: "ok";
			answerable: boolean;
			answerText: string | null;
			citedEvidenceIds: string[];
			conflictingEvidenceIds?: [string, string][];
	  }
	| AiFailure;

export type AiSubject =
	| { kind: "consultation"; id: string }
	| { kind: "referenceDocument"; id: string }
	| { kind: "question"; id: string };

export interface ConsultationAi {
	readonly mode: "fixture" | "workersAi";
	readonly modelIds: {
		transcription: string;
		masking: string;
		summary: string;
		embedding: string;
		answer: string;
	};
	transcribe(input: {
		window: AudioWindow;
		language: "ja";
		consultationTitle: string;
		referenceDocumentNames: string[];
		subject: AiSubject;
	}): Promise<TranscribeResult>;
	proposeMasks(input: {
		passages: { id: string; text: string }[];
		subject: AiSubject;
	}): Promise<MaskProposalResult>;
	summarize(input: {
		title: string;
		passages: { id: string; startMs: number; maskedText: string }[];
		subject: AiSubject;
	}): Promise<SummaryResult>;
	embed(input: {
		texts: string[];
		subject: AiSubject;
	}): Promise<EmbeddingResult>;
	answer(input: {
		question: string;
		evidence: AnswerEvidence[];
		subject: AiSubject;
	}): Promise<AnswerResult>;
}

export interface ConsultationRepositories {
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
			patch: Partial<
				Pick<
					Consultation,
					"status" | "failureCode" | "confirmedAt" | "confirmedByUserId"
				>
			>,
		): Promise<void>;
		purgeExpired(tenantId: string, nowIso: string): Promise<string[]>;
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
		findById(
			consultationId: string,
			recordingId: string,
		): Promise<ConsultationRecording | null>;
		insert(row: ConsultationRecording): Promise<void>;
		update(row: ConsultationRecording): Promise<void>;
	};
	chunks: {
		find(
			recordingId: string,
			sequence: number,
		): Promise<ConsultationRecordingChunk | null>;
		listByRecording(recordingId: string): Promise<ConsultationRecordingChunk[]>;
		claim(row: ConsultationRecordingChunk): Promise<boolean>;
		release(recordingId: string, sequence: number): Promise<void>;
		markTranscribed(
			recordingId: string,
			sequence: number,
			transcribedAt: string,
		): Promise<void>;
	};
	screenCaptures: {
		find(
			recordingId: string,
			sequence: number,
		): Promise<ConsultationScreenCapture | null>;
		findAtOrBefore(
			recordingId: string,
			offsetMs: number,
		): Promise<ConsultationScreenCapture | null>;
		listByRecording(recordingId: string): Promise<ConsultationScreenCapture[]>;
		upsert(row: ConsultationScreenCapture): Promise<void>;
		insertWithinLimits(
			row: ConsultationScreenCapture,
			limits: ScreenCaptureLimits,
		): Promise<boolean>;
	};
	passages: {
		listByConsultation(
			consultationId: string,
			limit: number,
			offset: number,
		): Promise<{ items: ConsultationPassage[]; total: number }>;
		findById(
			consultationId: string,
			passageId: string,
		): Promise<ConsultationPassage | null>;
		maxSequence(consultationId: string): Promise<number>;
		insertMany(rows: ConsultationPassage[]): Promise<void>;
		updateSpeaker(passageId: string, speaker: SpeakerRef | null): Promise<void>;
		updateAddressee(
			passageId: string,
			userId: string | null,
			participantId?: string | null,
		): Promise<void>;
		updateExpertNote(passageId: string, note: string | null): Promise<void>;
		updateMaskedText(passageId: string, maskedText: string): Promise<void>;
		compareAndSetMaskedText(
			passageId: string,
			expectedMaskedText: string,
			maskedText: string,
		): Promise<boolean>;
		updateTextAndMasks(
			passageId: string,
			text: string,
			maskedText: string,
			masks: ConsultationPassageMask[],
			removedMaskIds: string[],
		): Promise<void>;
	};
	masks: {
		listByConsultation(
			consultationId: string,
		): Promise<ConsultationPassageMask[]>;
		findById(
			consultationId: string,
			maskId: string,
		): Promise<ConsultationPassageMask | null>;
		insertMany(rows: ConsultationPassageMask[]): Promise<void>;
		updateDecision(maskId: string, decision: MaskDecision): Promise<void>;
	};
	summaries: {
		find(consultationId: string): Promise<ConsultationSummary | null>;
		upsert(row: ConsultationSummary): Promise<void>;
	};
	referenceDocuments: {
		findById(tenantId: string, id: string): Promise<ReferenceDocument | null>;
		insert(
			row: ReferenceDocument,
			passages: ReferenceDocumentPassage[],
		): Promise<void>;
	};
	questions: {
		findById(tenantId: string, id: string): Promise<Question | null>;
		insertWithAnswer(
			question: Question,
			answer: QuestionAnswer,
			citations: AnswerCitation[],
		): Promise<void>;
	};
	aiUsage: {
		record(row: {
			id: string;
			tenantId: string;
			operation:
				| "transcription"
				| "masking"
				| "summary"
				| "embedding"
				| "answer";
			modelId: string;
			consultationId: string | null;
			questionId: string | null;
			inputUnits: number;
			outputUnits: number;
			createdAt: string;
		}): Promise<void>;
	};
	objects: {
		put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
		get(key: string): Promise<Uint8Array | null>;
		delete(key: string): Promise<void>;
	};
}

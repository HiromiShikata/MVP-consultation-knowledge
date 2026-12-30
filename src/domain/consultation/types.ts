export type Microphone = "builtin" | "external";
export type CaptureSource = "fullScreen" | "window";
export type ConsultationStatus =
	| "registered"
	| "recording"
	| "transcribing"
	| "awaitingReview"
	| "confirmed"
	| "failed";
export type ConsultationFailureCode =
	"transcriptionUnavailable" | "aiUnavailable" | "recordingTimedOut";
export type ConsentDecision = "granted" | "declined";
export type RecordingSource = "live" | "upload";
export type RecordingStatus = "recording" | "saved" | "failed" | "abandoned";
export type SpeakerRef =
	| { kind: "participant"; participantId: string }
	| { kind: "staff"; userId: string };
export type MaskKind = "personName" | "address" | "phone" | "other";
export type MaskSource = "ai" | "manual";
export type MaskDecision = "proposed" | "accepted" | "rejected";
export type ReferenceDocumentKind =
	| "internalPolicy"
	| "officialPage"
	| "other"
	| "estimate"
	| "procedure"
	| "venue"
	| "price"
	| "guide"
	| "catalog";
export type ReferenceDocumentStatus = "valid" | "pendingUpdate";
export type AnswerStatus = "answered" | "noEvidence";

export type PrivacyNoticeItem = { label: string; value: string };

export type PrivacyNoticeVersion = {
	id: string;
	tenantId: string;
	version: number;
	items: PrivacyNoticeItem[];
	createdByUserId: string;
	createdAt: string;
};

export type Consultation = {
	id: string;
	tenantId: string;
	organizationId: string;
	assigneeUserId: string;
	title: string;
	scheduledAt: string;
	plannedMicrophone: Microphone;
	plannedCaptureSource: CaptureSource;
	status: ConsultationStatus;
	failureCode: ConsultationFailureCode | null;
	createdByUserId: string;
	createdAt: string;
	retentionUntilAt: string;
	confirmedAt: string | null;
	confirmedByUserId: string | null;
	purgedAt: string | null;
};

export type ConsultationParticipant = {
	id: string;
	consultationId: string;
	displayName: string;
	position: number;
};

export type ConsultationConsent = {
	participantId: string;
	decision: ConsentDecision;
	privacyNoticeVersionId: string;
	decidedByUserId: string;
	decidedAt: string;
};

export type ConsultationRecording = {
	id: string;
	consultationId: string;
	source: RecordingSource;
	status: RecordingStatus;
	microphone: Microphone | null;
	captureSource: CaptureSource | null;
	startedAt: string;
	lastReceivedAt: string;
	endedAt: string | null;
	durationMs: number | null;
};

export type ConsultationRecordingChunk = {
	recordingId: string;
	sequence: number;
	byteSize: number;
	sha256: string;
	objectKey: string;
	transcribedAt: string | null;
};

export type ConsultationScreenCapture = {
	recordingId: string;
	sequence: number;
	offsetMs: number;
	byteSize: number;
	objectKey: string;
};

export type ConsultationPassage = {
	id: string;
	consultationId: string;
	recordingId: string;
	sequence: number;
	startMs: number;
	endMs: number;
	text: string;
	maskedText: string;
	speaker: SpeakerRef | null;
	addresseeUserId?: string | null;
	addresseeParticipantId?: string | null;
	expertNote: string | null;
};

export type ConsultationPassageMask = {
	id: string;
	passageId: string;
	startChar: number;
	endChar: number;
	kind: MaskKind;
	source: MaskSource;
	decision: MaskDecision;
};

export type ConsultationSummary = {
	consultationId: string;
	desireText: string;
	decisionText: string;
	decisionReasonText: string;
	nextActionText: string;
	source: "ai" | "staff";
	updatedByUserId: string | null;
	updatedAt: string;
};

export type ReferenceDocument = {
	previousReferenceDocumentId?: string | null;
	version?: string | null;
	issuingDepartment?: string | null;
	lastUpdatedAt?: string | null;
	url?: string | null;
	id: string;
	tenantId: string;
	organizationId: string;
	name: string;
	kind: ReferenceDocumentKind;
	sharedToChildOrganizations: boolean;
	status: ReferenceDocumentStatus;
	contentType: "text/plain" | "text/markdown";
	createdByUserId: string;
	createdAt: string;
	updatedAt: string;
};

export type ReferenceDocumentPassage = {
	heading?: string | null;
	id: string;
	referenceDocumentId: string;
	sequence: number;
	text: string;
};

export type Question = {
	id: string;
	tenantId: string;
	askedByUserId: string;
	text: string;
	askedAt: string;
};

export type QuestionAnswer = {
	questionId: string;
	status: AnswerStatus;
	answerText: string | null;
	modelId: string | null;
	answeredAt: string;
};

export type AnswerCitation =
	| {
			kind: "consultationPassage";
			passageId: string;
			rank: number;
			score: number;
	  }
	| {
			kind: "referenceDocumentPassage";
			passageId: string;
			rank: number;
			score: number;
	  };

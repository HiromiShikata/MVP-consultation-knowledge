export type ConsultationStatus =
	| "registered"
	| "recording"
	| "transcribing"
	| "awaitingReview"
	| "confirmed"
	| "failed";

export type ConfirmationGap = "speakers" | "masks" | "summary";

export type MaskKind = "personName" | "address" | "phone" | "other";

export const MASK_KIND_LABELS: Record<MaskKind, string> = {
	personName: "人名",
	address: "住所",
	phone: "電話",
	other: "その他",
};

export type MaskDecision = "proposed" | "accepted" | "rejected";

export type SpeakerRef =
	| { kind: "participant"; participantId: string }
	| { kind: "staff"; userId: string };

export type SpeakerView =
	| { kind: "participant"; id: string; name: string }
	| { kind: "staff"; id: string; name: string };

export type PassageItem = {
	id: string;
	sequence: number;
	startMs: number;
	endMs: number;
	timeLabel: string;
	speaker: SpeakerView | null;
	addressee?: { id: string; name: string } | null;
	maskedText: string;
	text?: string;
	expertNote?: string | null;
};

export type PassagePage = {
	items: PassageItem[];
	total: number;
	limit: number;
	offset: number;
};

export type MaskItem = {
	id: string;
	passageId: string;
	startChar: number;
	endChar: number;
	kind: MaskKind;
	source: "ai" | "manual";
	decision: MaskDecision;
	span: string;
};

export type SummaryItem = {
	desireText: string;
	decisionText: string;
	decisionReasonText: string;
	nextActionText: string;
	source: "ai" | "staff";
	updatedAt: string;
};

export type ConsultationDetail = {
	id: string;
	title: string;
	status: ConsultationStatus;
	failureCode: string | null;
	assignee: { id: string; name: string };
	organization: { id: string; name: string };
	participants: {
		id: string;
		displayName: string;
		consent: { decision: "pending" | "granted" | "declined" };
	}[];
	recording: {
		id: string;
		source: "live" | "upload";
		status: string;
		durationMs: number | null;
	} | null;
	summary: SummaryItem | null;
	counts: {
		passages: number;
		passagesWithoutSpeaker: number | null;
		proposedMasks: number | null;
	};
	confirmedAt: string | null;
	capabilities: { canRecord: boolean; canReview: boolean };
};

export type StaffOption = { id: string; name: string };

export const CONFIRMATION_GAP_LABELS: Record<ConfirmationGap, string> = {
	speakers: "話者が決まっていない発言があります",
	masks: "伏せ字の候補に未決定のものがあります",
	summary: "要点の「要望」と「判断」を入力してください",
};

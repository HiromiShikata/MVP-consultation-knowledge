type CitationTrust = { level: "high" | "medium" | "low"; reason: string };

export type QuestionCitation =
	| {
			kind: "consultationPassage";
			consultationId: string;
			consultationTitle: string;
			passageId: string;
			startMs: number;
			timeLabel: string;
			speakerName: string | null;
			speakerDepartment?: string | null;
			speakerPosition?: string | null;
			experienceYears?: number | null;
			addresseeName?: string | null;
			recordedAt?: string | null;
			confirmedByName?: string | null;
			confirmedAt?: string | null;
			trust?: CitationTrust;
			quote: string;
			screenCapture: {
				recordingId: string;
				sequence: number;
				offsetMs: number;
				url: string;
			} | null;
	  }
	| {
			kind: "referenceDocumentPassage";
			referenceDocumentId: string;
			name: string;
			sequence: number;
			version?: string | null;
			issuingDepartment?: string | null;
			lastUpdatedAt?: string | null;
			url?: string | null;
			heading?: string | null;
			trust?: CitationTrust;
			quote: string;
	  };

export type QuestionDetail = {
	id: string;
	text: string;
	askedAt: string;
	status: "answered" | "noEvidence";
	answer: { text: string } | null;
	citations: QuestionCitation[];
	conflicts?: {
		first: { quote: string; trust: CitationTrust };
		second: { quote: string; trust: CitationTrust };
	}[];
	citationsRemoved: boolean;
	expired: boolean;
};

export type AnswerState =
	"expired" | "evidenceRemoved" | "noEvidence" | "answered";

export function answerStateOf(detail: QuestionDetail): AnswerState {
	if (detail.expired) return "expired";
	if (detail.citationsRemoved) return "evidenceRemoved";
	if (detail.answer === null) return "noEvidence";
	return "answered";
}

export function citationHrefOf(
	citation: QuestionCitation,
	tenantSlug: string,
): string {
	return citation.kind === "consultationPassage"
		? `/t/${tenantSlug}/consultations/${citation.consultationId}?tab=transcript&passage=${citation.passageId}`
		: `/t/${tenantSlug}/reference-documents/${citation.referenceDocumentId}?passage=${citation.sequence}`;
}

export function displayedCitationsOf(
	citations: readonly QuestionCitation[],
): QuestionCitation[] {
	const rank = { high: 0, medium: 1, low: 2 };
	return [...citations].sort(
		(a, b) => rank[a.trust?.level ?? "low"] - rank[b.trust?.level ?? "low"],
	);
}

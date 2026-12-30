import {
	evidenceTrustAssess,
	type EvidenceTrust,
} from "../consultation/evidenceTrust";
import type {
	AnswerCitation,
	AnswerStatus,
	Question,
} from "../consultation/types";
import {
	canViewConsultation,
	canViewReferenceDocument,
} from "../consultation/consultationVisibility";
import { timeLabelOf } from "../question/questionRules";
import type {
	CitationSources,
	ConsultationPassageSource,
	QuestionCaller,
	QuestionPorts,
	ReferencePassageSource,
} from "./questionPorts";

export type QuestionCitationView =
	| {
			kind: "consultationPassage";
			consultationId: string;
			consultationTitle: string;
			passageId: string;
			startMs: number;
			timeLabel: string;
			speakerName: string | null;
			speakerDepartment: string | null;
			speakerPosition: string | null;
			experienceYears: number | null;
			addresseeName: string | null;
			recordedAt: string | null;
			confirmedByName: string | null;
			confirmedAt: string | null;
			trust: EvidenceTrust;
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
			version: string | null;
			issuingDepartment: string | null;
			lastUpdatedAt: string | null;
			url: string | null;
			heading: string | null;
			trust: EvidenceTrust;
			quote: string;
	  };

export type QuestionConflictView = {
	first: { quote: string; trust: EvidenceTrust };
	second: { quote: string; trust: EvidenceTrust };
};

export type QuestionDetailView = {
	id: string;
	text: string;
	askedAt: string;
	status: AnswerStatus;
	answer: { text: string } | null;
	citations: QuestionCitationView[];
	citationsRemoved: boolean;
	expired: boolean;
	conflicts?: QuestionConflictView[];
};

export type QuestionSummaryView = {
	id: string;
	text: string;
	askedAt: string;
	status: AnswerStatus;
	answerPreview: string | null;
};

export function screenCaptureUrl(input: {
	consultationId: string;
	recordingId: string;
	sequence: number;
}): string {
	return `/api/consultations/${encodeURIComponent(input.consultationId)}/recordings/${encodeURIComponent(input.recordingId)}/screen-captures/${input.sequence}`;
}

export async function loadQuestionDetail(
	ports: Pick<QuestionPorts, "questions" | "evidence">,
	caller: QuestionCaller,
	question: Question,
): Promise<QuestionDetailView> {
	const base = {
		id: question.id,
		text: question.text,
		askedAt: question.askedAt,
	};
	const stored = await ports.questions.findAnswer(question.id);
	if (stored === null)
		return {
			...base,
			status: "answered",
			answer: null,
			citations: [],
			citationsRemoved: false,
			expired: true,
		};
	if (stored.answer.status === "noEvidence")
		return {
			...base,
			status: "noEvidence",
			answer: null,
			citations: [],
			citationsRemoved: false,
			expired: false,
		};
	const { citations, citationsRemoved } = await visibleCitationsOf(
		ports,
		caller,
		stored.citations,
	);
	const visibleById = new Map(
		[...stored.citations]
			.sort((first, second) => first.rank - second.rank)
			.map((citation, index) => [citation.passageId, citations[index]]),
	);
	const conflicts: QuestionConflictView[] = citationsRemoved
		? []
		: (stored.conflicts ?? []).flatMap(([firstId, secondId]) => {
				const first = visibleById.get(firstId);
				const second = visibleById.get(secondId);
				return first && second
					? [
							{
								first: { quote: first.quote, trust: first.trust },
								second: { quote: second.quote, trust: second.trust },
							},
						]
					: [];
			});
	return {
		...base,
		...(conflicts.length > 0 ? { conflicts } : {}),
		status: stored.answer.status,
		answer:
			citationsRemoved ||
			citations.length === 0 ||
			stored.answer.answerText === null
				? null
				: { text: stored.answer.answerText },
		citations,
		citationsRemoved,
		expired: false,
	};
}

/**
 * Checks every saved citation against what the caller can see now. The views
 * of the visible ones are returned in rank order; `citationsRemoved` is true
 * when any citation is invisible or no longer exists.
 */
export async function visibleCitationsOf(
	ports: Pick<QuestionPorts, "evidence">,
	caller: QuestionCaller,
	saved: AnswerCitation[],
): Promise<{ citations: QuestionCitationView[]; citationsRemoved: boolean }> {
	const citations: QuestionCitationView[] = [];
	let citationsRemoved = false;
	for (const citation of [...saved].sort((a, b) => a.rank - b.rank)) {
		const view = await citationViewOf(
			ports,
			caller,
			citation.kind,
			citation.passageId,
		);
		if (view === null) citationsRemoved = true;
		else citations.push(view);
	}
	return { citations, citationsRemoved };
}

async function citationViewOf(
	ports: Pick<QuestionPorts, "evidence">,
	caller: QuestionCaller,
	kind: "consultationPassage" | "referenceDocumentPassage",
	passageId: string,
): Promise<QuestionCitationView | null> {
	if (kind === "consultationPassage") {
		const source = await ports.evidence.findConsultationPassage(
			caller.tenantId,
			passageId,
		);
		return source === null ? null : consultationCitationViewOf(caller, source);
	}
	const source = await ports.evidence.findReferencePassage(
		caller.tenantId,
		passageId,
	);
	return source === null ? null : referenceCitationViewOf(caller, source);
}

/** Same rules as `visibleCitationsOf`, over sources already fetched in a batch. */
export function visibleCitationsFromSources(
	caller: QuestionCaller,
	saved: AnswerCitation[],
	sources: CitationSources,
): { citationsRemoved: boolean } {
	let citationsRemoved = false;
	for (const citation of saved) {
		const view =
			citation.kind === "consultationPassage"
				? consultationSourceView(
						caller,
						sources.consultationPassages,
						citation.passageId,
					)
				: referenceSourceView(
						caller,
						sources.referencePassages,
						citation.passageId,
					);
		if (view === null) citationsRemoved = true;
	}
	return { citationsRemoved };
}

function consultationSourceView(
	caller: QuestionCaller,
	sources: ReadonlyMap<string, ConsultationPassageSource>,
	passageId: string,
): QuestionCitationView | null {
	const source = sources.get(passageId);
	return source === undefined
		? null
		: consultationCitationViewOf(caller, source);
}

function referenceSourceView(
	caller: QuestionCaller,
	sources: ReadonlyMap<string, ReferencePassageSource>,
	passageId: string,
): QuestionCitationView | null {
	const source = sources.get(passageId);
	return source === undefined ? null : referenceCitationViewOf(caller, source);
}

function consultationCitationViewOf(
	caller: QuestionCaller,
	source: ConsultationPassageSource,
): QuestionCitationView | null {
	const visible = canViewConsultation(
		{
			assigneeUserId: source.assigneeUserId,
			organizationId: source.organizationId,
		},
		{ userId: caller.userId },
		caller.askScope,
	);
	if (!visible) return null;
	return {
		kind: "consultationPassage",
		consultationId: source.consultationId,
		consultationTitle: source.consultationTitle,
		passageId: source.passageId,
		startMs: source.startMs,
		timeLabel: timeLabelOf(source.startMs),
		speakerName: source.speakerName,
		speakerDepartment: source.speakerDepartment ?? null,
		speakerPosition: source.speakerPosition ?? null,
		experienceYears: source.experienceYears ?? null,
		addresseeName: source.addresseeName ?? null,
		recordedAt: source.recordedAt ?? null,
		confirmedByName: source.confirmedByName ?? null,
		confirmedAt: source.confirmedAt ?? null,
		trust: evidenceTrustAssess(
			source.trustSource ?? {
				kind: "statement",
				experienceYears: null,
				speakerUserId: null,
				confirmedByUserId: null,
			},
			caller.minimumExperienceYears,
		),
		quote: source.quote,
		screenCapture:
			source.screenCapture && caller.canViewScreenCaptures
				? {
						...source.screenCapture,
						url: screenCaptureUrl({
							consultationId: source.consultationId,
							recordingId: source.screenCapture.recordingId,
							sequence: source.screenCapture.sequence,
						}),
					}
				: null,
	};
}

function referenceCitationViewOf(
	caller: QuestionCaller,
	source: ReferencePassageSource,
): QuestionCitationView | null {
	const visible = canViewReferenceDocument(
		{
			organizationId: source.organizationId,
			sharedToChildOrganizations: source.sharedToChildOrganizations,
		},
		caller.documentScope ?? caller.askScope,
		caller.organizations,
	);
	if (!visible) return null;
	return {
		kind: "referenceDocumentPassage",
		referenceDocumentId: source.referenceDocumentId,
		name: source.name,
		sequence: source.sequence,
		version: source.version ?? null,
		issuingDepartment: source.issuingDepartment ?? null,
		lastUpdatedAt: source.lastUpdatedAt ?? null,
		url: source.url ?? null,
		heading: source.heading ?? null,
		trust: evidenceTrustAssess(
			source.trustSource ?? {
				kind: "document",
				isCurrentVersion: null,
				isOfficial: null,
			},
			caller.minimumExperienceYears,
		),
		quote: source.quote,
	};
}

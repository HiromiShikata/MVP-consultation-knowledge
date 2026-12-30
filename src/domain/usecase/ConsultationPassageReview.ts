import type {
	Consultation,
	ConsultationParticipant,
	ConsultationPassage,
	SpeakerRef,
} from "../consultation/types";
import { passageTimeLabel } from "../consultation/passageTimeLabel";
import { maskedTextOf } from "../consultation/maskedText";
import {
	acceptedMaskRanges,
	passageMasksAfterTextChange,
} from "../consultation/passageMaskRanges";
import type { ConsultationRepositories } from "./consultationPorts";
import {
	type ConsultationReviewResult,
	failure,
	success,
} from "./ConsultationReviewResult";

export type SpeakerView =
	| { kind: "participant"; id: string; name: string }
	| { kind: "staff"; id: string; name: string };

type PassageListBase = {
	id: string;
	sequence: number;
	startMs: number;
	endMs: number;
	timeLabel: string;
	speaker: SpeakerView | null;
	addressee: { id: string; name: string } | null;
	maskedText: string;
};

export type PassageListItem =
	| (PassageListBase & { text: string; expertNote: string | null })
	| PassageListBase;

export type PassageListPage = {
	items: PassageListItem[];
	total: number;
	limit: number;
	offset: number;
};

export type PassageReviewRepositories = {
	passages: Pick<
		ConsultationRepositories["passages"],
		| "listByConsultation"
		| "findById"
		| "updateSpeaker"
		| "updateAddressee"
		| "updateExpertNote"
		| "updateTextAndMasks"
	>;
	participants: Pick<
		ConsultationRepositories["participants"],
		"listByConsultation" | "findById"
	>;
	masks?: Pick<ConsultationRepositories["masks"], "listByConsultation">;
};

export type PassageReviewDeps = {
	repositories: PassageReviewRepositories;
	staffNameOf: (userId: string) => Promise<string>;
	staffSpeakerAllowed: (userId: string) => Promise<boolean>;
	addresseeAllowed: (userId: string, tenantId: string) => Promise<boolean>;
};

export type PassageTextReviewDeps = PassageReviewDeps & {
	repositories: PassageReviewRepositories & {
		masks: Pick<ConsultationRepositories["masks"], "listByConsultation">;
	};
};

const NOTE_MAX_LENGTH = 500;
const PASSAGE_TEXT_MAX_LENGTH = 1000;

async function speakerViewOf(
	deps: PassageReviewDeps,
	participants: ConsultationParticipant[],
	speaker: SpeakerRef | null,
): Promise<SpeakerView | null> {
	if (speaker === null) return null;
	if (speaker.kind === "participant") {
		const participant = participants.find(
			(row) => row.id === speaker.participantId,
		);
		if (participant === undefined) return null;
		return {
			kind: "participant",
			id: participant.id,
			name: participant.displayName,
		};
	}
	return {
		kind: "staff",
		id: speaker.userId,
		name: await deps.staffNameOf(speaker.userId),
	};
}

export async function savePassageText(
	deps: PassageTextReviewDeps,
	input: {
		consultation: Consultation;
		passageId: string;
		text: string;
	},
): Promise<
	ConsultationReviewResult<{ id: string; text: string; maskedText: string }>
> {
	if (input.consultation.status !== "awaitingReview")
		return failure({ status: "stateConflict" });
	const passage = await deps.repositories.passages.findById(
		input.consultation.id,
		input.passageId,
	);
	if (passage === null) return failure({ status: "notFound" });
	const text = input.text.trim();
	if (text.length === 0 || text.length > PASSAGE_TEXT_MAX_LENGTH)
		return failure({ status: "invalidRequest" });
	const currentMasks = (
		await deps.repositories.masks.listByConsultation(input.consultation.id)
	).filter((mask) => mask.passageId === passage.id);
	const masks = passageMasksAfterTextChange(passage.text, text, currentMasks);
	const maskedText = maskedTextOf(text, acceptedMaskRanges(masks));
	if (
		text !== passage.text ||
		masks.some((mask, index) => mask !== currentMasks[index])
	)
		await deps.repositories.passages.updateTextAndMasks(
			passage.id,
			text,
			maskedText,
			masks,
			currentMasks
				.filter((mask) => !masks.some((nextMask) => nextMask.id === mask.id))
				.map((mask) => mask.id),
		);
	return success({ id: passage.id, text, maskedText });
}

export async function listConsultationPassages(
	deps: PassageReviewDeps,
	input: {
		consultation: Consultation;
		reviewer: boolean;
		limit: number;
		offset: number;
	},
): Promise<PassageListPage> {
	const page = await deps.repositories.passages.listByConsultation(
		input.consultation.id,
		input.limit,
		input.offset,
	);
	const participants = await deps.repositories.participants.listByConsultation(
		input.consultation.id,
	);
	const items: PassageListItem[] = [];
	for (const passage of page.items) {
		const base: PassageListBase = {
			id: passage.id,
			sequence: passage.sequence,
			startMs: passage.startMs,
			endMs: passage.endMs,
			timeLabel: passageTimeLabel(passage.startMs),
			speaker: await speakerViewOf(deps, participants, passage.speaker),
			addressee:
				passage.addresseeParticipantId &&
				participants.some((p) => p.id === passage.addresseeParticipantId)
					? {
							id: `participant:${passage.addresseeParticipantId}`,
							name: input.reviewer
								? (participants.find(
										(p) => p.id === passage.addresseeParticipantId,
									)?.displayName ?? "お客様")
								: "お客様",
						}
					: passage.addresseeUserId &&
							(await deps.addresseeAllowed(
								passage.addresseeUserId,
								input.consultation.tenantId,
							))
						? {
								id: passage.addresseeUserId,
								name: await deps.staffNameOf(passage.addresseeUserId),
							}
						: null,
			maskedText: passage.maskedText,
		};
		items.push(
			input.reviewer
				? { ...base, text: passage.text, expertNote: passage.expertNote }
				: base,
		);
	}
	return { items, total: page.total, limit: input.limit, offset: input.offset };
}

export async function assignPassageAddressee(
	deps: PassageReviewDeps,
	input: {
		consultation: Consultation;
		passageId: string;
		addresseeUserId: string | null;
		addresseeParticipantId?: string | null;
	},
): Promise<
	ConsultationReviewResult<{ id: string; addresseeUserId: string | null }>
> {
	if (input.consultation.status !== "awaitingReview")
		return failure({ status: "stateConflict" });
	const passage = await deps.repositories.passages.findById(
		input.consultation.id,
		input.passageId,
	);
	if (passage === null) return failure({ status: "notFound" });
	if (
		input.addresseeParticipantId &&
		(input.addresseeUserId ||
			!(
				await deps.repositories.participants.listByConsultation(
					input.consultation.id,
				)
			).some((p) => p.id === input.addresseeParticipantId))
	)
		return failure({ status: "invalidReference" });
	if (
		input.addresseeUserId !== null &&
		!(await deps.addresseeAllowed(
			input.addresseeUserId,
			input.consultation.tenantId,
		))
	)
		return failure({ status: "invalidReference" });
	if (
		(passage.addresseeUserId ?? null) !== input.addresseeUserId ||
		(passage.addresseeParticipantId ?? null) !==
			(input.addresseeParticipantId ?? null)
	)
		await deps.repositories.passages.updateAddressee(
			passage.id,
			input.addresseeUserId,
			input.addresseeParticipantId ?? null,
		);
	return success({ id: passage.id, addresseeUserId: input.addresseeUserId });
}

export async function assignPassageSpeaker(
	deps: PassageReviewDeps,
	input: {
		consultation: Consultation;
		passageId: string;
		speaker: SpeakerRef | null;
	},
): Promise<
	ConsultationReviewResult<{ id: string; speaker: SpeakerRef | null }>
> {
	if (input.consultation.status !== "awaitingReview")
		return failure({ status: "stateConflict" });
	const passage = await deps.repositories.passages.findById(
		input.consultation.id,
		input.passageId,
	);
	if (passage === null) return failure({ status: "notFound" });
	if (input.speaker !== null) {
		const valid =
			input.speaker.kind === "participant"
				? (await deps.repositories.participants.findById(
						input.consultation.id,
						input.speaker.participantId,
					)) !== null
				: await deps.staffSpeakerAllowed(input.speaker.userId);
		if (!valid) return failure({ status: "invalidReference" });
	}
	if (!sameSpeaker(passage.speaker, input.speaker))
		await deps.repositories.passages.updateSpeaker(passage.id, input.speaker);
	return success({ id: passage.id, speaker: input.speaker });
}

function sameSpeaker(
	first: SpeakerRef | null,
	second: SpeakerRef | null,
): boolean {
	if (first === null || second === null) return first === second;
	if (first.kind === "participant" && second.kind === "participant")
		return first.participantId === second.participantId;
	if (first.kind === "staff" && second.kind === "staff")
		return first.userId === second.userId;
	return false;
}

export async function saveExpertNote(
	deps: PassageReviewDeps,
	input: {
		consultation: Consultation;
		passageId: string;
		note: string | null;
	},
): Promise<
	ConsultationReviewResult<{ id: string; expertNote: string | null }>
> {
	if (input.consultation.status !== "awaitingReview")
		return failure({ status: "stateConflict" });
	const passage: ConsultationPassage | null =
		await deps.repositories.passages.findById(
			input.consultation.id,
			input.passageId,
		);
	if (passage === null) return failure({ status: "notFound" });
	const note = input.note === null || input.note === "" ? null : input.note;
	if (note !== null && note.length > NOTE_MAX_LENGTH)
		return failure({ status: "invalidRequest" });
	if (note !== passage.expertNote)
		await deps.repositories.passages.updateExpertNote(passage.id, note);
	return success({ id: passage.id, expertNote: note });
}

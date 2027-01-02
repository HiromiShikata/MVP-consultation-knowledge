import type {
	Consultation,
	ConsultationPassage,
	ConsultationPassageMask,
	MaskDecision,
	MaskKind,
} from "../consultation/types";
import { maskedTextOf, rangesOverlap } from "../consultation/maskedText";
import type { ConsultationRepositories } from "./consultationPorts";
import {
	type ConsultationReviewResult,
	failure,
	success,
} from "./ConsultationReviewResult";

export type MaskView = ConsultationPassageMask & { span: string };

export type MaskReviewRepositories = {
	masks: Pick<
		ConsultationRepositories["masks"],
		"listByConsultation" | "findById" | "insertMany" | "updateDecision"
	>;
	passages: Pick<
		ConsultationRepositories["passages"],
		"findById" | "listByConsultation" | "compareAndSetMaskedText"
	>;
};

export type MaskReviewDeps = {
	repositories: MaskReviewRepositories;
	newId: () => string;
};

export async function listConsultationMasks(
	deps: MaskReviewDeps,
	consultation: Consultation,
): Promise<MaskView[]> {
	const masks = await deps.repositories.masks.listByConsultation(
		consultation.id,
	);
	const passageIds = [...new Set(masks.map((mask) => mask.passageId))];
	const textByPassage = new Map<string, string>();
	for (const passageId of passageIds) {
		const passage = await deps.repositories.passages.findById(
			consultation.id,
			passageId,
		);
		if (passage !== null) textByPassage.set(passage.id, passage.text);
	}
	return masks.map((mask) => ({
		...mask,
		span: (textByPassage.get(mask.passageId) ?? "").slice(
			mask.startChar,
			mask.endChar,
		),
	}));
}

const MAX_MASKED_TEXT_REFRESH_ATTEMPTS = 5;

type MaskedTextRefresh =
	| { status: "refreshed"; maskedText: string }
	| { status: "notFound" }
	| { status: "conflict" };

async function computeMaskedText(
	deps: MaskReviewDeps,
	consultation: Consultation,
	passage: ConsultationPassage,
	decisionOverride: { maskId: string; decision: MaskDecision } | null,
): Promise<string> {
	const masks = await deps.repositories.masks.listByConsultation(
		consultation.id,
	);
	const acceptedRanges = masks
		.filter((mask) => mask.passageId === passage.id)
		.filter((mask) =>
			decisionOverride !== null && mask.id === decisionOverride.maskId
				? decisionOverride.decision === "accepted"
				: mask.decision === "accepted",
		)
		.map((mask) => ({ startChar: mask.startChar, endChar: mask.endChar }));
	return maskedTextOf(passage.text, acceptedRanges);
}

async function refreshMaskedText(
	deps: MaskReviewDeps,
	consultation: Consultation,
	passageId: string,
	decisionOverride: { maskId: string; decision: MaskDecision } | null,
): Promise<MaskedTextRefresh> {
	for (let attempt = 0; attempt < MAX_MASKED_TEXT_REFRESH_ATTEMPTS; attempt++) {
		const passage = await deps.repositories.passages.findById(
			consultation.id,
			passageId,
		);
		if (passage === null) return { status: "notFound" };
		const maskedText = await computeMaskedText(
			deps,
			consultation,
			passage,
			decisionOverride,
		);
		const written = await deps.repositories.passages.compareAndSetMaskedText(
			passageId,
			passage.maskedText,
			maskedText,
		);
		if (!written) continue;
		const confirmed = await computeMaskedText(
			deps,
			consultation,
			passage,
			decisionOverride,
		);
		if (confirmed === maskedText) return { status: "refreshed", maskedText };
	}
	return { status: "conflict" };
}

export async function decideConsultationMask(
	deps: MaskReviewDeps,
	input: {
		consultation: Consultation;
		maskId: string;
		decision: MaskDecision;
	},
): Promise<
	ConsultationReviewResult<{
		id: string;
		decision: MaskDecision;
		maskedText: string;
	}>
> {
	if (input.consultation.status !== "awaitingReview")
		return failure({ status: "stateConflict" });
	const mask = await deps.repositories.masks.findById(
		input.consultation.id,
		input.maskId,
	);
	if (mask === null) return failure({ status: "notFound" });
	if (mask.source === "manual" && input.decision === "proposed")
		return failure({ status: "stateConflict" });
	if (mask.decision !== input.decision)
		await deps.repositories.masks.updateDecision(mask.id, input.decision);
	const refresh = await refreshMaskedText(
		deps,
		input.consultation,
		mask.passageId,
		{
			maskId: mask.id,
			decision: input.decision,
		},
	);
	if (refresh.status === "notFound") return failure({ status: "notFound" });
	if (refresh.status === "conflict")
		return failure({ status: "stateConflict" });
	return success({
		id: mask.id,
		decision: input.decision,
		maskedText: refresh.maskedText,
	});
}

export async function addManualMask(
	deps: MaskReviewDeps,
	input: {
		consultation: Consultation;
		passageId: string;
		startChar: number;
		endChar: number;
		kind: MaskKind;
	},
): Promise<
	ConsultationReviewResult<ConsultationPassageMask & { maskedText: string }>
> {
	if (input.consultation.status !== "awaitingReview")
		return failure({ status: "stateConflict" });
	const passage = await deps.repositories.passages.findById(
		input.consultation.id,
		input.passageId,
	);
	if (passage === null) return failure({ status: "notFound" });
	const range = { startChar: input.startChar, endChar: input.endChar };
	const validRange =
		Number.isInteger(range.startChar) &&
		Number.isInteger(range.endChar) &&
		range.startChar >= 0 &&
		range.endChar <= passage.text.length &&
		range.startChar < range.endChar;
	if (!validRange) return failure({ status: "invalidRequest" });
	const existing = (
		await deps.repositories.masks.listByConsultation(input.consultation.id)
	).filter((mask) => mask.passageId === passage.id);
	const conflicts = existing.some(
		(mask) =>
			(mask.decision === "accepted" && rangesOverlap(mask, range)) ||
			(mask.startChar === range.startChar && mask.endChar === range.endChar),
	);
	if (conflicts) return failure({ status: "maskConflict" });
	const created: ConsultationPassageMask = {
		id: deps.newId(),
		passageId: passage.id,
		startChar: range.startChar,
		endChar: range.endChar,
		kind: input.kind,
		source: "manual",
		decision: "accepted",
	};
	await deps.repositories.masks.insertMany([created]);
	const refresh = await refreshMaskedText(
		deps,
		input.consultation,
		passage.id,
		null,
	);
	if (refresh.status === "notFound") return failure({ status: "notFound" });
	if (refresh.status === "conflict")
		return failure({ status: "stateConflict" });
	return success({ ...created, maskedText: refresh.maskedText });
}

import type {
	Consultation,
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
		"findById" | "listByConsultation" | "updateMaskedText"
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

async function refreshMaskedText(
	deps: MaskReviewDeps,
	consultation: Consultation,
	passageId: string,
	decisionOverride: { maskId: string; decision: MaskDecision } | null,
): Promise<string | null> {
	const passage = await deps.repositories.passages.findById(
		consultation.id,
		passageId,
	);
	if (passage === null) return null;
	const masks = await deps.repositories.masks.listByConsultation(
		consultation.id,
	);
	const acceptedRanges = masks
		.filter((mask) => mask.passageId === passageId)
		.filter((mask) =>
			decisionOverride !== null && mask.id === decisionOverride.maskId
				? decisionOverride.decision === "accepted"
				: mask.decision === "accepted",
		)
		.map((mask) => ({ startChar: mask.startChar, endChar: mask.endChar }));
	const maskedText = maskedTextOf(passage.text, acceptedRanges);
	await deps.repositories.passages.updateMaskedText(passageId, maskedText);
	return maskedText;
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
	const maskedText = await refreshMaskedText(
		deps,
		input.consultation,
		mask.passageId,
		{
			maskId: mask.id,
			decision: input.decision,
		},
	);
	if (maskedText === null) return failure({ status: "notFound" });
	return success({ id: mask.id, decision: input.decision, maskedText });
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
	const maskedText = await refreshMaskedText(
		deps,
		input.consultation,
		passage.id,
		null,
	);
	if (maskedText === null) return failure({ status: "notFound" });
	return success({ ...created, maskedText });
}

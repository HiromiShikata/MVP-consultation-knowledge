import type { Consultation, ConsultationSummary } from "../consultation/types";
import type { ConsultationRepositories } from "./consultationPorts";
import {
	type ConsultationReviewResult,
	failure,
	success,
} from "./ConsultationReviewResult";

export type SummaryFields = {
	desireText: string;
	decisionText: string;
	decisionReasonText: string;
	nextActionText: string;
};

export type SummaryReviewRepositories = {
	summaries: Pick<ConsultationRepositories["summaries"], "find" | "upsert">;
};

export type SummaryReviewDeps = {
	repositories: SummaryReviewRepositories;
	nowIso: () => string;
};

const FIELD_MAX_LENGTH = 500;

export async function saveConsultationSummary(
	deps: SummaryReviewDeps,
	input: {
		consultation: Consultation;
		fields: SummaryFields;
		updatedByUserId: string;
	},
): Promise<ConsultationReviewResult<ConsultationSummary>> {
	if (input.consultation.status !== "awaitingReview")
		return failure({ status: "stateConflict" });
	const lengthsValid = Object.values(input.fields).every(
		(text) => text.length <= FIELD_MAX_LENGTH,
	);
	if (!lengthsValid) return failure({ status: "invalidRequest" });
	const current = await deps.repositories.summaries.find(input.consultation.id);
	const unchanged =
		current !== null &&
		current.source === "staff" &&
		current.desireText === input.fields.desireText &&
		current.decisionText === input.fields.decisionText &&
		current.decisionReasonText === input.fields.decisionReasonText &&
		current.nextActionText === input.fields.nextActionText;
	if (current !== null && unchanged) return success(current);
	const saved: ConsultationSummary = {
		consultationId: input.consultation.id,
		...input.fields,
		source: "staff",
		updatedByUserId: input.updatedByUserId,
		updatedAt: deps.nowIso(),
	};
	await deps.repositories.summaries.upsert(saved);
	return success(saved);
}

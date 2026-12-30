import type { Consultation, ConsultationStatus } from "../consultation/types";
import {
	judgeConsultationStatusChange,
	type ConsultationState,
} from "../consultation/consultationStatus";
import type { ConsultationRepositories } from "./consultationPorts";
import {
	type ConfirmationGap,
	type ConsultationReviewResult,
	failure,
	success,
} from "./ConsultationReviewResult";

export type ConsultationStatusTarget =
	"registered" | "transcribing" | "confirmed";

export type ConsultationStatusChangeRepositories = {
	consultations: Pick<
		ConsultationRepositories["consultations"],
		"updateStatus"
	>;
	recordings: Pick<
		ConsultationRepositories["recordings"],
		"findActive" | "update"
	>;
	passages: Pick<ConsultationRepositories["passages"], "listByConsultation">;
	masks: Pick<ConsultationRepositories["masks"], "listByConsultation">;
	summaries: Pick<ConsultationRepositories["summaries"], "find">;
};

export type ConsultationIndexOutcome = "ok" | "aiDailyLimit" | "aiUnavailable";

export type ConsultationStatusChangeDeps = {
	repositories: ConsultationStatusChangeRepositories;
	nowIso: () => string;
	indexPassages: (
		consultation: Consultation,
	) => Promise<ConsultationIndexOutcome>;
};

export type ConsultationStatusChangeActor = {
	userId: string;
	canRecord: boolean;
	canReview: boolean;
};

export type ConsultationStatusChanged = {
	status: ConsultationStatus;
	confirmedAt: string | null;
};

const PAGE_SIZE = 200;

function stateOf(consultation: Consultation): ConsultationState | null {
	if (consultation.status === "failed")
		return consultation.failureCode === null
			? null
			: { status: "failed", failureCode: consultation.failureCode };
	return { status: consultation.status, failureCode: null };
}

function targetState(target: ConsultationStatusTarget): ConsultationState {
	return { status: target, failureCode: null };
}

async function unresolvedBeforeConfirm(
	deps: ConsultationStatusChangeDeps,
	consultation: Consultation,
): Promise<ConfirmationGap[]> {
	const unresolved: ConfirmationGap[] = [];
	let withoutSpeaker = 0;
	let offset = 0;
	for (;;) {
		const page = await deps.repositories.passages.listByConsultation(
			consultation.id,
			PAGE_SIZE,
			offset,
		);
		withoutSpeaker += page.items.filter(
			(passage) => passage.speaker === null,
		).length;
		offset += PAGE_SIZE;
		if (offset >= page.total || page.items.length === 0) break;
	}
	if (withoutSpeaker > 0) unresolved.push("speakers");
	const masks = await deps.repositories.masks.listByConsultation(
		consultation.id,
	);
	if (masks.some((mask) => mask.decision === "proposed"))
		unresolved.push("masks");
	const summary = await deps.repositories.summaries.find(consultation.id);
	if (
		summary === null ||
		summary.desireText === "" ||
		summary.decisionText === ""
	)
		unresolved.push("summary");
	return unresolved;
}

export async function changeConsultationStatus(
	deps: ConsultationStatusChangeDeps,
	input: {
		consultation: Consultation;
		target: ConsultationStatusTarget;
		actor: ConsultationStatusChangeActor;
	},
): Promise<ConsultationReviewResult<ConsultationStatusChanged>> {
	const { consultation, target, actor } = input;
	const from = stateOf(consultation);
	if (from === null) return failure({ status: "stateConflict" });
	const judgement = judgeConsultationStatusChange(from, targetState(target));
	if (judgement.outcome === "notAllowed")
		return failure({ status: "stateConflict" });
	if (judgement.outcome === "unchanged")
		return success({
			status: consultation.status,
			confirmedAt: consultation.confirmedAt,
		});

	if (target === "confirmed") {
		if (!actor.canReview) return failure({ status: "forbidden" });
		const unresolved = await unresolvedBeforeConfirm(deps, consultation);
		if (unresolved.length > 0)
			return failure({ status: "confirmationIncomplete", unresolved });
		const indexed = await deps.indexPassages(consultation);
		if (indexed !== "ok") return failure({ status: indexed });
		const confirmedAt = deps.nowIso();
		await deps.repositories.consultations.updateStatus(
			consultation.tenantId,
			consultation.id,
			{
				status: "confirmed",
				failureCode: null,
				confirmedAt,
				confirmedByUserId: actor.userId,
			},
		);
		return success({ status: "confirmed", confirmedAt });
	}

	if (target === "transcribing") {
		if (!actor.canRecord && !actor.canReview)
			return failure({ status: "forbidden" });
		const recording = await deps.repositories.recordings.findActive(
			consultation.id,
		);
		if (recording === null || recording.status !== "saved")
			return failure({ status: "stateConflict" });
		await deps.repositories.consultations.updateStatus(
			consultation.tenantId,
			consultation.id,
			{ status: "transcribing", failureCode: null },
		);
		return success({ status: "transcribing", confirmedAt: null });
	}

	if (!actor.canRecord) return failure({ status: "forbidden" });
	const timedOutRecording = await deps.repositories.recordings.findActive(
		consultation.id,
	);
	if (timedOutRecording !== null)
		await deps.repositories.recordings.update({
			...timedOutRecording,
			status: "abandoned",
		});
	await deps.repositories.consultations.updateStatus(
		consultation.tenantId,
		consultation.id,
		{ status: "registered", failureCode: null },
	);
	return success({ status: "registered", confirmedAt: null });
}

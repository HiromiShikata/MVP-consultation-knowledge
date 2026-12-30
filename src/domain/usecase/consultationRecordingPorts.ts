import type { ConsultationState } from "../consultation/consultationStatus";
import type { Consultation } from "../consultation/types";
import type { ConsultationRepositories } from "./consultationPorts";

export type ConsultationRecordingPorts = Pick<
	ConsultationRepositories,
	| "consultations"
	| "participants"
	| "consents"
	| "recordings"
	| "chunks"
	| "screenCaptures"
	| "objects"
>;

export type ConsultationRecordingCaller = {
	tenantId: string;
	userId: string;
	canSeeOrganization(organizationId: string): Promise<boolean>;
};

export async function findVisibleConsultation(
	ports: Pick<ConsultationRecordingPorts, "consultations">,
	caller: ConsultationRecordingCaller,
	consultationId: string,
	nowIso: string,
): Promise<Consultation | null> {
	const consultation = await ports.consultations.findById(
		caller.tenantId,
		consultationId,
	);
	if (!consultation) return null;
	if (consultation.purgedAt !== null) return null;
	if (consultation.retentionUntilAt <= nowIso) return null;
	if (consultation.assigneeUserId === caller.userId) return consultation;
	return (await caller.canSeeOrganization(consultation.organizationId))
		? consultation
		: null;
}

export type ConsentCheck = { complete: true } | { complete: false };

export async function checkConsentComplete(
	ports: Pick<ConsultationRecordingPorts, "participants" | "consents">,
	consultationId: string,
): Promise<ConsentCheck> {
	const participants =
		await ports.participants.listByConsultation(consultationId);
	if (participants.length === 0) return { complete: false };
	const consents = await ports.consents.listByConsultation(consultationId);
	const complete = participants.every((participant) =>
		consents.some(
			(consent) =>
				consent.participantId === participant.id &&
				consent.decision === "granted",
		),
	);
	return complete ? { complete: true } : { complete: false };
}

export function consultationStateOf(
	consultation: Consultation,
): ConsultationState | null {
	if (consultation.status !== "failed")
		return { status: consultation.status, failureCode: null };
	return consultation.failureCode === null
		? null
		: { status: "failed", failureCode: consultation.failureCode };
}

import type {
	Consultation,
	ConsultationConsent,
	ConsentDecision,
} from "../consultation/types";
import type { ConsultationManagementRepositories } from "./consultationManagementPorts";

type AtomicConsentRepository = {
	insertIfAbsent?: (row: ConsultationConsent) => Promise<boolean>;
};

const consentLocks = new Map<string, Promise<void>>();

async function withConsentLock<T>(key: string, action: () => Promise<T>) {
	const previous = consentLocks.get(key) ?? Promise.resolve();
	let release!: () => void;
	const current = new Promise<void>((resolve) => {
		release = resolve;
	});
	const queued = previous.then(() => current);
	consentLocks.set(key, queued);
	await previous;
	try {
		return await action();
	} finally {
		release();
		if (consentLocks.get(key) === queued) consentLocks.delete(key);
	}
}

export type ConsentDecideResult =
	| { ok: true; consent: ConsultationConsent; changed: boolean }
	| {
			ok: false;
			reason:
				| "notFound"
				| "privacyNoticeChanged"
				| "consentAlreadyDecided"
				| "stateConflict";
	  };

export async function ConsultationConsentDecide(
	repositories: Pick<
		ConsultationManagementRepositories,
		"privacyNotices" | "participants" | "consents"
	>,
	input: {
		consultation: Consultation;
		participantId: string;
		decision: ConsentDecision;
		privacyNoticeVersionId: string;
		actorUserId: string;
		nowIso: string;
	},
): Promise<ConsentDecideResult> {
	const { consultation } = input;
	const participant = await repositories.participants.findById(
		consultation.id,
		input.participantId,
	);
	if (!participant) return { ok: false, reason: "notFound" };

	const latest = await repositories.privacyNotices.findLatest(
		consultation.tenantId,
	);
	if (!latest || latest.id !== input.privacyNoticeVersionId)
		return { ok: false, reason: "privacyNoticeChanged" };

	const existing = (
		await repositories.consents.listByConsultation(consultation.id)
	).find((consent) => consent.participantId === participant.id);
	if (existing) {
		if (existing.decision === input.decision)
			return { ok: true, consent: existing, changed: false };
		return { ok: false, reason: "consentAlreadyDecided" };
	}

	if (consultation.status !== "registered")
		return { ok: false, reason: "stateConflict" };

	const consent: ConsultationConsent = {
		participantId: participant.id,
		decision: input.decision,
		privacyNoticeVersionId: latest.id,
		decidedByUserId: input.actorUserId,
		decidedAt: input.nowIso,
	};
	const atomicRepository = repositories.consents as AtomicConsentRepository;
	if (atomicRepository.insertIfAbsent) {
		const inserted = await atomicRepository.insertIfAbsent(consent);
		if (!inserted) {
			const stored = (
				await repositories.consents.listByConsultation(consultation.id)
			).find((consent) => consent.participantId === participant.id);
			if (stored?.decision === input.decision)
				return { ok: true, consent: stored, changed: false };
			return { ok: false, reason: "consentAlreadyDecided" };
		}
		return { ok: true, consent, changed: true };
	}

	return withConsentLock(`${consultation.id}:${participant.id}`, async () => {
		const current = (
			await repositories.consents.listByConsultation(consultation.id)
		).find((consent) => consent.participantId === participant.id);
		if (current) {
			if (current.decision === input.decision)
				return { ok: true, consent: current, changed: false };
			return { ok: false, reason: "consentAlreadyDecided" };
		}
		await repositories.consents.upsert(consent);
		return { ok: true, consent, changed: true };
	});
}

export type ParticipantRemoveResult =
	| { ok: true }
	| { ok: false; reason: "stateConflict" | "consentAlreadyDecided" };

export async function ConsultationParticipantRemove(
	repositories: Pick<
		ConsultationManagementRepositories,
		"participants" | "consents"
	>,
	input: { consultation: Consultation; participantId: string },
): Promise<ParticipantRemoveResult> {
	const { consultation } = input;
	const participant = await repositories.participants.findById(
		consultation.id,
		input.participantId,
	);
	if (!participant) return { ok: true };
	if (consultation.status !== "registered")
		return { ok: false, reason: "stateConflict" };

	const participants = await repositories.participants.listByConsultation(
		consultation.id,
	);
	const consents = await repositories.consents.listByConsultation(
		consultation.id,
	);
	const decision = consents.find(
		(consent) => consent.participantId === participant.id,
	)?.decision;
	if (decision === "granted")
		return { ok: false, reason: "consentAlreadyDecided" };
	if (participants.length <= 1) return { ok: false, reason: "stateConflict" };

	await repositories.participants.delete(consultation.id, participant.id);
	return { ok: true };
}

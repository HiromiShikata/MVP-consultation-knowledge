export type ParticipantConsentView = {
	id: string;
	displayName: string;
	position: number;
	consent: { decision: "pending" | "granted" | "declined" };
};

export function consentProgressOf(
	participants: readonly ParticipantConsentView[],
) {
	const granted = participants.filter(
		(participant) => participant.consent.decision === "granted",
	).length;
	const declined = participants.some(
		(participant) => participant.consent.decision === "declined",
	);
	return {
		granted,
		total: participants.length,
		hasDeclined: declined,
		canStart: participants.length > 0 && granted === participants.length,
	};
}

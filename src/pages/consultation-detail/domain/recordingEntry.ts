export type RecordingEntry =
	| { kind: "consent"; consentHref: string }
	| { kind: "record"; recordHref: string; uploadHref: string };

// The server accepts a recording only when at least one participant is present
// and every participant has granted consent (E7), so the entry mirrors that rule.
export function recordingEntryOf(input: {
	basePath: string;
	status: string;
	canRecord: boolean;
	participants: { consent: { decision: "pending" | "granted" | "declined" } }[];
}): RecordingEntry | null {
	if (!input.canRecord || input.status !== "registered") return null;
	const consentComplete =
		input.participants.length > 0 &&
		input.participants.every(
			(participant) => participant.consent.decision === "granted",
		);
	if (!consentComplete)
		return { kind: "consent", consentHref: `${input.basePath}/consent` };
	return {
		kind: "record",
		recordHref: `${input.basePath}/recording`,
		uploadHref: `${input.basePath}/recording/upload`,
	};
}

export type RecordingPhase =
	| "loading"
	| "forbidden"
	| "notFound"
	| "ready"
	| "starting"
	| "recording"
	| "paused"
	| "finishing"
	| "transcribing"
	| "finished"
	| "consentMissing"
	| "notRecording"
	| "interrupted"
	| "failed";

export type ConsentDecision = "pending" | "granted" | "declined";

export function allParticipantsConsented(
	participants: readonly { consent: { decision: ConsentDecision } }[],
): boolean {
	return (
		participants.length > 0 &&
		participants.every(
			(participant) => participant.consent.decision === "granted",
		)
	);
}

export type RecordingViewModel = {
	title: string;
	participants: string[];
	phase: RecordingPhase;
	elapsedText: string;
	pendingCount: number;
	failedCount: number;
	previewUrl: string | null;
	passages: {
		id: string;
		timeLabel: string;
		speakerName: string | null;
		text: string;
	}[];
	errorMessage: string | null;
	consentHref: string;
	detailHref: string;
	onStart: () => void;
	onPause: () => void;
	onResume: () => void;
	onFinish: () => void;
	onRetry: () => void;
};

export function tenantSlugFromPath(pathname: string): string {
	const match = pathname.match(/^\/t\/([^/]+)\//);
	return match?.[1] ?? "";
}

export function consultationPath(
	tenantSlug: string,
	consultationId: string,
	suffix = "",
): string {
	return `/t/${tenantSlug}/consultations/${consultationId}${suffix}`;
}

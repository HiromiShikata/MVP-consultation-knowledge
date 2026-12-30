import type { ConsultationFailureCode, ConsultationStatus } from "./types";

export type ConsultationState =
	| { status: "failed"; failureCode: ConsultationFailureCode }
	| { status: Exclude<ConsultationStatus, "failed">; failureCode: null };

export type ConsultationStatusChangeJudgement =
	{ outcome: "unchanged" } | { outcome: "allowed" } | { outcome: "notAllowed" };

export function consultationStateKey(state: ConsultationState): string {
	return state.failureCode === null
		? state.status
		: `${state.status}/${state.failureCode}`;
}

const ALLOWED_CHANGE_KEYS: ReadonlySet<string> = new Set([
	"registered->recording",
	"recording->transcribing",
	"recording->failed/recordingTimedOut",
	"transcribing->awaitingReview",
	"transcribing->failed/transcriptionUnavailable",
	"transcribing->failed/aiUnavailable",
	"failed/transcriptionUnavailable->transcribing",
	"failed/aiUnavailable->transcribing",
	"failed/recordingTimedOut->registered",
	"awaitingReview->confirmed",
]);

export function judgeConsultationStatusChange(
	from: ConsultationState,
	to: ConsultationState,
): ConsultationStatusChangeJudgement {
	const fromKey = consultationStateKey(from);
	const toKey = consultationStateKey(to);
	if (fromKey === toKey) return { outcome: "unchanged" };
	if (ALLOWED_CHANGE_KEYS.has(`${fromKey}->${toKey}`))
		return { outcome: "allowed" };
	return { outcome: "notAllowed" };
}

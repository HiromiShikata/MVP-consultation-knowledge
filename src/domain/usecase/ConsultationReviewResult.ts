export type ConsultationReviewFailure =
	| { status: "forbidden" }
	| { status: "notFound" }
	| { status: "invalidRequest" }
	| { status: "invalidReference" }
	| { status: "stateConflict" }
	| { status: "maskConflict" }
	| { status: "confirmationIncomplete"; unresolved: ConfirmationGap[] }
	| { status: "aiUnavailable" }
	| { status: "aiDailyLimit" };

export type ConfirmationGap = "speakers" | "masks" | "summary";

export type ConsultationReviewResult<T> =
	{ ok: true; value: T } | { ok: false; failure: ConsultationReviewFailure };

export const success = <T>(value: T): ConsultationReviewResult<T> => ({
	ok: true,
	value,
});

export const failure = <T>(
	reason: ConsultationReviewFailure,
): ConsultationReviewResult<T> => ({ ok: false, failure: reason });

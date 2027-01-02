export type AttemptLimitReservation =
	| { allowed: true; windowStartIso: string }
	| { allowed: false; windowStartIso: string };

export interface AttemptLimitRepository {
	/**
	 * Decides and records one attempt in a single statement.
	 * Allowed while the window is open and the count is below the limit,
	 * or when the window has expired (a new window then starts at nowIso).
	 */
	reserve(input: {
		scope: string;
		keyHash: string;
		nowIso: string;
		windowMs: number;
		limit: number;
		restartWindowAtLimit: boolean;
	}): Promise<AttemptLimitReservation>;
	release(input: {
		scope: string;
		keyHash: string;
		windowStartIso: string;
	}): Promise<void>;
	/** Removes windows that started before cutoffIso. */
	deleteWindowsStartedBefore(cutoffIso: string): Promise<void>;
}

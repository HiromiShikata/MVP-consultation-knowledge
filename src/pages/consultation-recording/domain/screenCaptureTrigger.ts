export const SCREEN_CAPTURE_INTERVAL_MS = 10000;
export const SCREEN_CHANGE_THRESHOLD = 12;

export type ScreenCaptureDecision =
	{ capture: true; reason: "changed" | "interval" } | { capture: false };

export function changeScore(previous: Uint8Array, next: Uint8Array): number {
	if (previous.length !== next.length || next.length === 0)
		return Number.POSITIVE_INFINITY;
	let total = 0;
	for (let index = 0; index < next.length; index += 1)
		total += Math.abs((next[index] ?? 0) - (previous[index] ?? 0));
	return total / next.length;
}

export function decideScreenCapture(input: {
	previous: Uint8Array | null;
	next: Uint8Array;
	msSinceLastCapture: number | null;
}): ScreenCaptureDecision {
	if (input.previous === null || input.msSinceLastCapture === null)
		return { capture: true, reason: "interval" };
	if (changeScore(input.previous, input.next) >= SCREEN_CHANGE_THRESHOLD)
		return { capture: true, reason: "changed" };
	if (input.msSinceLastCapture >= SCREEN_CAPTURE_INTERVAL_MS)
		return { capture: true, reason: "interval" };
	return { capture: false };
}

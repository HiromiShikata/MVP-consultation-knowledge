export type ScreenCaptureItem = {
	sequence: number;
	offsetMs: number;
	url: string;
};

// The capture on screen at a passage's time: the latest capture whose offset is
// not after the time, or the earliest capture when the time comes before all of them.
export function screenCaptureAt(
	captures: readonly ScreenCaptureItem[],
	timeMs: number,
): ScreenCaptureItem | null {
	const ordered = [...captures].sort(
		(left, right) => left.offsetMs - right.offsetMs,
	);
	const first = ordered[0];
	if (first === undefined) return null;
	let current = first;
	for (const capture of ordered) {
		if (capture.offsetMs <= timeMs) current = capture;
	}
	return current;
}

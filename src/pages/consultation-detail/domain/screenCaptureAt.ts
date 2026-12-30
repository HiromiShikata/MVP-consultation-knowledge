export type ScreenCaptureItem = {
	sequence: number;
	offsetMs: number;
	url: string;
};

export function screenCaptureAt(
	captures: readonly ScreenCaptureItem[],
	timeMs: number,
): ScreenCaptureItem | null {
	const ordered = [...captures].sort(
		(left, right) => left.offsetMs - right.offsetMs,
	);
	const first = ordered[0];
	if (first === undefined) return null;
	let current: ScreenCaptureItem | null = null;
	for (const capture of ordered) {
		if (capture.offsetMs <= timeMs) current = capture;
	}
	return current;
}

export type ChunkPosition = {
	index: number;
	offsetSeconds: number;
};

// The start of each chunk on the whole-recording timeline, from the length of each chunk in order.
export const chunkStartsOf = (
	durationsSeconds: readonly number[],
): number[] => {
	const starts: number[] = [];
	let elapsed = 0;
	for (const duration of durationsSeconds) {
		starts.push(elapsed);
		elapsed += duration;
	}
	return starts;
};

export const totalSecondsOf = (durationsSeconds: readonly number[]): number =>
	durationsSeconds.reduce((total, duration) => total + duration, 0);

// The chunk holding a whole-recording time, and the time inside that chunk; out-of-range times are clamped.
export const locateTime = (
	durationsSeconds: readonly number[],
	seconds: number,
): ChunkPosition => {
	const starts = chunkStartsOf(durationsSeconds);
	if (starts.length === 0) return { index: 0, offsetSeconds: 0 };
	const lastIndex = starts.length - 1;
	if (seconds <= 0) return { index: 0, offsetSeconds: 0 };
	if (seconds >= starts[lastIndex] + durationsSeconds[lastIndex]) {
		return {
			index: lastIndex,
			offsetSeconds: durationsSeconds[lastIndex],
		};
	}
	let index = 0;
	while (index < lastIndex && starts[index + 1] <= seconds) index += 1;
	return { index, offsetSeconds: seconds - starts[index] };
};

// m:ss, or h:mm:ss from one hour; the fraction of a second is dropped.
export const formatClock = (seconds: number): string => {
	const whole = Math.floor(seconds);
	const hours = Math.floor(whole / 3600);
	const minutes = Math.floor((whole % 3600) / 60);
	const rest = String(whole % 60).padStart(2, "0");
	return hours > 0
		? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
		: `${minutes}:${rest}`;
};

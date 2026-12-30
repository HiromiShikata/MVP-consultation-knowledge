export type CharRange = { startChar: number; endChar: number };

export function rangesOverlap(first: CharRange, second: CharRange): boolean {
	return first.startChar < second.endChar && second.startChar < first.endChar;
}

export function maskedTextOf(
	text: string,
	acceptedRanges: CharRange[],
): string {
	const units = text.split("");
	for (const range of acceptedRanges) {
		const end = Math.min(range.endChar, units.length);
		for (let index = Math.max(range.startChar, 0); index < end; index += 1)
			units[index] = "■";
	}
	return units.join("");
}

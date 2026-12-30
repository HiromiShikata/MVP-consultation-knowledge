import type { ConsultationPassageMask } from "./types";

type TextChange = {
	previousStart: number;
	previousEnd: number;
	nextStart: number;
	nextEnd: number;
};

const NEARBY_CHARACTERS = 2;

function commonLengthTable(previous: string[], next: string[]): Uint16Array[] {
	const table = Array.from(
		{ length: previous.length + 1 },
		() => new Uint16Array(next.length + 1),
	);
	for (let row = previous.length - 1; row >= 0; row -= 1)
		for (let column = next.length - 1; column >= 0; column -= 1)
			table[row][column] =
				previous[row] === next[column]
					? table[row + 1][column + 1] + 1
					: Math.max(table[row + 1][column], table[row][column + 1]);
	return table;
}

function characterChanges(previous: string[], next: string[]): TextChange[] {
	const table = commonLengthTable(previous, next);
	const changes: TextChange[] = [];
	let row = 0;
	let column = 0;
	while (row < previous.length || column < next.length) {
		if (
			row < previous.length &&
			column < next.length &&
			previous[row] === next[column]
		) {
			row += 1;
			column += 1;
			continue;
		}
		const previousStart = row;
		const nextStart = column;
		while (
			(row < previous.length || column < next.length) &&
			!(
				row < previous.length &&
				column < next.length &&
				previous[row] === next[column]
			)
		) {
			if (
				column >= next.length ||
				(row < previous.length &&
					table[row + 1][column] >= table[row][column + 1])
			)
				row += 1;
			else column += 1;
		}
		const last = changes.at(-1);
		if (last && previousStart - last.previousEnd <= NEARBY_CHARACTERS) {
			last.previousEnd = row;
			last.nextEnd = column;
		} else
			changes.push({
				previousStart,
				previousEnd: row,
				nextStart,
				nextEnd: column,
			});
	}
	return changes;
}

function codeUnitOffsets(characters: string[]): number[] {
	const offsets = [0];
	for (const character of characters)
		offsets.push(offsets[offsets.length - 1] + character.length);
	return offsets;
}

function textChanges(previousText: string, nextText: string): TextChange[] {
	const previous = Array.from(previousText);
	const next = Array.from(nextText);
	const previousOffsets = codeUnitOffsets(previous);
	const nextOffsets = codeUnitOffsets(next);
	return characterChanges(previous, next).map((change) => ({
		previousStart: previousOffsets[change.previousStart],
		previousEnd: previousOffsets[change.previousEnd],
		nextStart: nextOffsets[change.nextStart],
		nextEnd: nextOffsets[change.nextEnd],
	}));
}

const lengthDifference = (change: TextChange) =>
	change.nextEnd -
	change.nextStart -
	(change.previousEnd - change.previousStart);

export function passageMasksAfterTextChange(
	previousText: string,
	nextText: string,
	masks: ConsultationPassageMask[],
): ConsultationPassageMask[] {
	const changes = textChanges(previousText, nextText);
	return masks
		.map((mask) => {
			const overlapping = changes.filter(
				(change) =>
					change.previousStart < mask.endChar &&
					change.previousEnd > mask.startChar,
			);
			const shift = changes
				.filter((change) => change.previousEnd <= mask.startChar)
				.reduce((sum, change) => sum + lengthDifference(change), 0);
			const growth = overlapping.reduce(
				(sum, change) => sum + lengthDifference(change),
				0,
			);
			const first = overlapping.at(0);
			const last = overlapping.at(-1);
			return {
				...mask,
				startChar:
					first && first.previousStart < mask.startChar
						? first.nextStart
						: mask.startChar + shift,
				endChar:
					last && last.previousEnd > mask.endChar
						? last.nextEnd
						: mask.endChar + shift + growth,
			};
		})
		.filter((mask) => mask.endChar > mask.startChar);
}

export function acceptedMaskRanges(
	masks: ConsultationPassageMask[],
): { startChar: number; endChar: number }[] {
	return masks
		.filter((mask) => mask.decision === "accepted")
		.map(({ startChar, endChar }) => ({ startChar, endChar }));
}

import type { EvidenceTrust } from "./evidenceTrust";

export type EvidenceConflict = [string, string];

export function evidenceConflictParse(
	input: unknown,
	evidenceIds: readonly string[],
): EvidenceConflict[] {
	if (!Array.isArray(input)) return [];
	const known = new Set(evidenceIds);
	const result: EvidenceConflict[] = [];
	for (const pair of input) {
		if (
			!Array.isArray(pair) ||
			pair.length !== 2 ||
			typeof pair[0] !== "string" ||
			typeof pair[1] !== "string" ||
			pair[0] === pair[1] ||
			!known.has(pair[0]) ||
			!known.has(pair[1]) ||
			result.some(
				([first, second]) =>
					(first === pair[0] && second === pair[1]) ||
					(first === pair[1] && second === pair[0]),
			)
		)
			continue;
		result.push([pair[0], pair[1]]);
	}
	return result;
}

export function evidenceConflictHighLowSelect(
	pairs: readonly EvidenceConflict[],
	levels: ReadonlyMap<string, EvidenceTrust["level"]>,
): EvidenceConflict[] {
	return pairs.filter(([first, second]) => {
		const firstLevel = levels.get(first);
		const secondLevel = levels.get(second);
		return (
			(firstLevel === "high" && secondLevel === "low") ||
			(firstLevel === "low" && secondLevel === "high")
		);
	});
}

export function evidenceConflictAnswerSupported(
	citedEvidenceIds: readonly string[],
	pairs: readonly EvidenceConflict[],
	levels: ReadonlyMap<string, EvidenceTrust["level"]>,
): boolean {
	const cited = new Set(citedEvidenceIds);
	if (citedEvidenceIds.some((id) => !levels.has(id))) return false;
	const rank = { high: 2, medium: 1, low: 0 };
	return pairs.every(([first, second]) => {
		const firstLevel = levels.get(first);
		const secondLevel = levels.get(second);
		if (firstLevel === undefined || secondLevel === undefined) return false;
		if (rank[firstLevel] > rank[secondLevel])
			return !cited.has(second) || cited.has(first);
		if (rank[secondLevel] > rank[firstLevel])
			return !cited.has(first) || cited.has(second);
		return true;
	});
}

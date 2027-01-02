import { passageTimeLabel } from "../consultation/passageTimeLabel";

export const QUESTION_TEXT_MAX_LENGTH = 300;
export const ANSWER_PREVIEW_LENGTH = 60;
export const EVIDENCE_MIN_SCORE = 0.3;
export const EVIDENCE_MAX_COUNT = 16;

export function parseQuestionText(value: unknown): string | null {
	if (typeof value !== "string") return null;
	if (value.trim().length === 0) return null;
	if ([...value].length > QUESTION_TEXT_MAX_LENGTH) return null;
	return value;
}

export function answerPreviewOf(answerText: string | null): string | null {
	if (answerText === null) return null;
	return [...answerText].slice(0, ANSWER_PREVIEW_LENGTH).join("");
}

export function cosineSimilarity(left: number[], right: number[]): number {
	if (left.length !== right.length)
		throw new Error(
			`embedding dimensions differ: ${left.length} and ${right.length}`,
		);
	let dot = 0;
	let leftNorm = 0;
	let rightNorm = 0;
	for (let index = 0; index < left.length; index += 1) {
		const leftValue = left[index] ?? 0;
		const rightValue = right[index] ?? 0;
		dot += leftValue * rightValue;
		leftNorm += leftValue * leftValue;
		rightNorm += rightValue * rightValue;
	}
	if (leftNorm === 0 || rightNorm === 0) return 0;
	return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export type ScoredEvidence<T extends { passageId: string }> = {
	evidence: T;
	score: number;
};

/**
 * Keeps one candidate per text: the most recently recorded copy is kept (the
 * later parent date first), then the smallest parent ID, then the smallest
 * passage ID. The result does not depend on the order of the candidates.
 */
export function oneCandidatePerText<
	T extends {
		passageId: string;
		parentId: string;
		recordedAt: string;
		text: string;
	},
>(candidates: T[]): T[] {
	const seenTexts = new Set<string>();
	return [...candidates]
		.sort(
			(left, right) =>
				Date.parse(right.recordedAt) - Date.parse(left.recordedAt) ||
				left.parentId.localeCompare(right.parentId) ||
				left.passageId.localeCompare(right.passageId),
		)
		.filter((candidate) => {
			if (seenTexts.has(candidate.text)) return false;
			seenTexts.add(candidate.text);
			return true;
		});
}

export function rankEvidence<
	T extends { passageId: string; vector?: number[]; similarity?: number },
>(questionVector: number[], candidates: T[]): ScoredEvidence<T>[] {
	return candidates
		.map((evidence) => ({
			evidence,
			score: similarityOf(questionVector, evidence),
		}))
		.filter((scored) => scored.score >= EVIDENCE_MIN_SCORE)
		.sort((left, right) =>
			right.score !== left.score
				? right.score - left.score
				: left.evidence.passageId.localeCompare(right.evidence.passageId),
		)
		.slice(0, EVIDENCE_MAX_COUNT);
}

function similarityOf(
	questionVector: number[],
	evidence: { passageId: string; vector?: number[]; similarity?: number },
): number {
	if (evidence.similarity !== undefined) return evidence.similarity;
	if (evidence.vector === undefined)
		throw new Error(
			`evidence ${evidence.passageId} has no vector or similarity`,
		);
	return cosineSimilarity(questionVector, evidence.vector);
}

export function timeLabelOf(startMs: number): string {
	return passageTimeLabel(startMs);
}

const QUESTION_ID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isQuestionId(value: string): boolean {
	return QUESTION_ID_PATTERN.test(value);
}

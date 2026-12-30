const CHUNK_MS = 60_000;

type CaptionPassage = {
	startMs: number;
	endMs: number;
	text?: string | null;
	maskedText: string;
};

export function captionCuesFor(
	passages: readonly CaptionPassage[],
	chunkStartMs: number,
) {
	return passages
		.filter(
			(passage) =>
				passage.endMs > chunkStartMs &&
				passage.startMs < chunkStartMs + CHUNK_MS,
		)
		.map((passage) => ({
			startSeconds: Math.max(0, passage.startMs - chunkStartMs) / 1000,
			endSeconds: Math.min(CHUNK_MS, passage.endMs - chunkStartMs) / 1000,
			text: passage.text ?? passage.maskedText,
		}));
}

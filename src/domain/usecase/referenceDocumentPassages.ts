export const REFERENCE_PASSAGE_MAX_CHARACTERS = 800;

const SENTENCE_END = "。";

const cutAtSentenceEnd = (characters: string[], start: number): number => {
	const end = Math.min(
		start + REFERENCE_PASSAGE_MAX_CHARACTERS,
		characters.length,
	);
	for (let index = end - 1; index >= start; index--) {
		if (characters[index] === SENTENCE_END) return index + 1 - start;
	}
	return end - start;
};

const splitLongParagraph = (paragraph: string): string[] => {
	const characters = Array.from(paragraph);
	const passages: string[] = [];
	let start = 0;
	while (characters.length - start > REFERENCE_PASSAGE_MAX_CHARACTERS) {
		const length = cutAtSentenceEnd(characters, start);
		passages.push(characters.slice(start, start + length).join(""));
		start += length;
	}
	passages.push(characters.slice(start).join(""));
	return passages;
};

export function splitReferenceDocumentText(text: string): string[] {
	return text
		.replace(/\r\n?/g, "\n")
		.split(/\n{2,}/)
		.map((paragraph) => paragraph.trim())
		.filter((paragraph) => paragraph.length > 0)
		.flatMap(splitLongParagraph);
}

export function splitReferenceDocumentTextWithHeadings(
	text: string,
): { text: string; heading: string | null }[] {
	let heading: string | null = null;
	const passages: { text: string; heading: string | null }[] = [];
	for (const paragraph of text
		.replace(/\r\n?/g, "\n")
		.split(/\n{2,}|\n(?=#{1,6}\s+)/)) {
		const trimmed = paragraph.trim();
		if (trimmed.length === 0) continue;
		const match = trimmed.match(/^#{1,6}\s+(.+?)\s*#*\s*(?:\n|$)/);
		if (match) heading = match[1];
		for (const passage of splitLongParagraph(trimmed))
			passages.push({ text: passage, heading });
	}
	return passages;
}

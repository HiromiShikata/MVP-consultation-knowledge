export const REFERENCE_PASSAGE_MAX_CHARACTERS = 800;

const SENTENCE_END = "。";

const cutAtSentenceEnd = (characters: string[]): number => {
	const window = characters.slice(0, REFERENCE_PASSAGE_MAX_CHARACTERS);
	const lastSentenceEnd = window.lastIndexOf(SENTENCE_END);
	return lastSentenceEnd === -1 ? window.length : lastSentenceEnd + 1;
};

const splitLongParagraph = (paragraph: string): string[] => {
	const passages: string[] = [];
	let rest = Array.from(paragraph);
	while (rest.length > REFERENCE_PASSAGE_MAX_CHARACTERS) {
		const cut = cutAtSentenceEnd(rest);
		passages.push(rest.slice(0, cut).join(""));
		rest = rest.slice(cut);
	}
	passages.push(rest.join(""));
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

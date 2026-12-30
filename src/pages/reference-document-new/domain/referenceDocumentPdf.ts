export type PdfTextRun = {
	text: string;
	hasEndOfLine: boolean;
	baselineY: number;
	fontHeight: number;
};

type PdfLine = { text: string; baselineY: number; fontHeight: number };

// A vertical gap wider than this many font heights starts a new paragraph.
const PARAGRAPH_GAP_IN_FONT_HEIGHTS = 1.8;

function linesOfPage(runs: readonly PdfTextRun[]): PdfLine[] {
	const lines: PdfLine[] = [];
	let current: PdfLine | null = null;
	for (const run of runs) {
		if (run.text !== "") {
			const startsNewLine =
				current === null ||
				Math.abs(current.baselineY - run.baselineY) > run.fontHeight / 2;
			if (startsNewLine) {
				if (current !== null) lines.push(current);
				current = {
					text: run.text,
					baselineY: run.baselineY,
					fontHeight: run.fontHeight,
				};
			} else if (current !== null) {
				current.text += run.text;
			}
		}
		if (run.hasEndOfLine && current !== null) {
			lines.push(current);
			current = null;
		}
	}
	if (current !== null) lines.push(current);
	return lines.filter((line) => line.text.trim() !== "");
}

// Paragraphs are split by blank vertical gaps and by page breaks. Lines inside
// one paragraph stay on separate lines.
export function paragraphsOfPdfPages(
	pages: readonly (readonly PdfTextRun[])[],
): string[] {
	const paragraphs: string[][] = [];
	for (const page of pages) {
		let previous: PdfLine | null = null;
		for (const line of linesOfPage(page)) {
			const startsParagraph =
				previous === null ||
				Math.abs(previous.baselineY - line.baselineY) >
					previous.fontHeight * PARAGRAPH_GAP_IN_FONT_HEIGHTS;
			if (startsParagraph) paragraphs.push([]);
			paragraphs[paragraphs.length - 1].push(line.text.trim());
			previous = line;
		}
	}
	return paragraphs.map((lines) => lines.join("\n"));
}

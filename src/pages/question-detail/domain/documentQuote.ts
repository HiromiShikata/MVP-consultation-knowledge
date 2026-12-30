/** Display only the body of a document excerpt, without Markdown formatting. */
export function documentQuote(text: string): string {
	return text
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.filter((line) => !/^\s{0,3}#{1,6}(?:\s|$)/.test(line))
		.filter((line) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(line))
		.map((line) =>
			line
				.replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+|>\s*)/, "")
				.replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1")
				.replace(/[*_`#|]/g, "")
				.trim(),
		)
		.filter(Boolean)
		.join(" ")
		.replace(/\s+/g, " ");
}

export function documentHeading(text: string): string {
	return text
		.replace(/^\s*(?:#{1,6}\s*)?(?:\d+[.．、]\s*)?/, "")
		.replace(/[*_`#|]/g, "")
		.trim();
}

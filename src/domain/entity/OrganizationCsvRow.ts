export type OrganizationCsvRow = { name: string; parentName: string | null };
export type CsvError = { line: number; message: string };
export type OrganizationCsvResult =
	{ ok: true; rows: OrganizationCsvRow[] } | { ok: false; errors: CsvError[] };

export const ORGANIZATION_CSV_COLUMNS = ["組織名", "親の組織名"] as const;

export const ORGANIZATION_CSV_SAMPLE_ROWS: ReadonlyArray<
	readonly [string, string]
> = [
	["例 東支店", ""],
	["例 東支店 / 相談部", "例 東支店"],
];

export function organizationCsvSampleText(): string {
	return [ORGANIZATION_CSV_COLUMNS, ...ORGANIZATION_CSV_SAMPLE_ROWS]
		.map((line) => line.join(","))
		.join("\n")
		.concat("\n");
}

const HEADER = ORGANIZATION_CSV_COLUMNS.join(",");

export function parseOrganizationCsv(
	text: string,
	existingOrganizationNames: ReadonlySet<string> = new Set(),
): OrganizationCsvResult {
	const lines = text
		.replace(/^\uFEFF/, "")
		.split(/\r?\n/)
		.filter((line, index, all) => line.length > 0 || index < all.length - 1);
	if (lines[0] !== HEADER)
		return {
			ok: false,
			errors: [
				{
					line: 1,
					message: "CSV の見出し行は「組織名,親の組織名」にしてください",
				},
			],
		};
	const rows: OrganizationCsvRow[] = [];
	const errors: CsvError[] = [];
	const names = new Set<string>();
	for (let index = 1; index < lines.length; index += 1) {
		const lineNumber = index + 1;
		const columns = lines[index]
			.split(",")
			.map((column) => column.trim().replace(/^"|"$/g, ""));
		if (columns.length !== 2) {
			errors.push({
				line: lineNumber,
				message: "列は 2 つ必要です",
			});
			continue;
		}
		const name = columns[0].trim();
		const parentName = columns[1].trim() || null;
		if (!name) {
			errors.push({
				line: lineNumber,
				message: "組織名がありません",
			});
			continue;
		}
		if (names.has(name)) {
			errors.push({
				line: lineNumber,
				message: "同じ組織名が複数あります",
			});
			continue;
		}
		names.add(name);
		rows.push({ name, parentName });
	}
	for (const [index, row] of rows.entries()) {
		if (
			row.parentName &&
			!names.has(row.parentName) &&
			!existingOrganizationNames.has(row.parentName)
		)
			errors.push({
				line: index + 2,
				message: "親の組織が見つかりません",
			});
	}
	const rowByName = new Map(rows.map((row) => [row.name, row]));
	for (const row of rows) {
		const seen = new Set<string>();
		let current: OrganizationCsvRow | undefined = row;
		while (current?.parentName) {
			if (seen.has(current.name)) {
				errors.push({
					line: rows.findIndex((candidate) => candidate.name === row.name) + 2,
					message: "親の組織が循環しています",
				});
				break;
			}
			seen.add(current.name);
			current = rowByName.get(current.parentName);
		}
	}
	return errors.length ? { ok: false, errors } : { ok: true, rows };
}

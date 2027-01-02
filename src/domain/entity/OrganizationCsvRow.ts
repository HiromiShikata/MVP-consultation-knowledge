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

/**
 * Splits one CSV line into fields. A comma inside a double-quoted field stays
 * part of that field, and a doubled quote inside a quoted field is one quote.
 * Returns null when a quoted field is never closed.
 */
function splitCsvFields(line: string): string[] | null {
	const fields: string[] = [];
	let field = "";
	let quoted = false;
	let index = 0;
	while (index < line.length) {
		const char = line[index];
		if (quoted) {
			if (char === '"' && line[index + 1] === '"') {
				field += '"';
				index += 1;
			} else if (char === '"') {
				quoted = false;
			} else {
				field += char;
			}
		} else if (char === '"') {
			quoted = true;
		} else if (char === ",") {
			fields.push(field);
			field = "";
		} else {
			field += char;
		}
		index += 1;
	}
	if (quoted) return null;
	fields.push(field);
	return fields;
}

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
		const fields = splitCsvFields(lines[index]);
		if (fields === null) {
			errors.push({
				line: lineNumber,
				message: "引用符が閉じていません",
			});
			continue;
		}
		const columns = fields.map((column) => column.trim());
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

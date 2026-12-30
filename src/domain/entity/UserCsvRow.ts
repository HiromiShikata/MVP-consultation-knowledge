export type CsvError = { line: number; message: string };

export type UserCsvRow = {
	name: string;
	email: string;
	organizationName: string;
	roleName: string;
	position?: string | null;
	experienceStartYear?: number | null;
};

export type UserCsvResult =
	{ ok: true; rows: UserCsvRow[] } | { ok: false; errors: CsvError[] };

export const USER_CSV_COLUMNS = [
	"氏名",
	"メール",
	"所属の組織名",
	"ロール名",
] as const;

export const USER_CSV_SAMPLE_ROWS: ReadonlyArray<
	readonly [string, string, string, string]
> = [
	["例 次郎", "jiro@example.com", "本社", "閲覧のみ"],
	["例 花子", "hanako@example.com", "本社", "閲覧のみ"],
];

export function userCsvSampleText(): string {
	return [USER_CSV_COLUMNS, ...USER_CSV_SAMPLE_ROWS]
		.map((line) => line.join(","))
		.join("\n")
		.concat("\n");
}

const OPTIONAL_COLUMNS = ["役職", "経験開始年"] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseUserCsv(text: string): UserCsvResult {
	const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
	const header = lines[0].split(",");
	const required = USER_CSV_COLUMNS.every(
		(column, index) => header[index] === column,
	);
	const optional = header.slice(USER_CSV_COLUMNS.length);
	if (
		!required ||
		optional.some(
			(column) =>
				!OPTIONAL_COLUMNS.includes(column as (typeof OPTIONAL_COLUMNS)[number]),
		) ||
		new Set(optional).size !== optional.length
	)
		return {
			ok: false,
			errors: [{ line: 1, message: "CSV の見出し行が正しくありません" }],
		};
	const rows: UserCsvRow[] = [];
	const errors: CsvError[] = [];
	const emails = new Set<string>();
	for (let index = 1; index < lines.length; index += 1) {
		if (!lines[index] && index === lines.length - 1) continue;
		const line = index + 1;
		const columns = lines[index].split(",").map((column) => column.trim());
		if (columns.length !== header.length) {
			errors.push({ line, message: "見出しと列の数が一致しません" });
			continue;
		}
		const [name, email, organizationName, roleName] = columns;
		if (!name) errors.push({ line, message: "氏名がありません" });
		if (!EMAIL.test(email))
			errors.push({
				line,
				message: "メールアドレスの形相談が正しくありません",
			});
		if (!organizationName)
			errors.push({ line, message: "所属の組織名がありません" });
		if (!roleName) errors.push({ line, message: "ロール名がありません" });
		if (emails.has(email))
			errors.push({ line, message: "同じメールアドレスが複数あります" });
		emails.add(email);
		const positionIndex = header.indexOf("役職");
		const yearIndex = header.indexOf("経験開始年");
		const yearText = yearIndex < 0 ? "" : columns[yearIndex];
		const experienceStartYear = yearText === "" ? null : Number(yearText);
		if (
			yearText !== "" &&
			(!/^\d+$/.test(yearText) ||
				!Number.isSafeInteger(experienceStartYear) ||
				experienceStartYear === null ||
				experienceStartYear < 1)
		)
			errors.push({ line, message: "経験開始年が正しくありません" });
		if (name && EMAIL.test(email) && organizationName && roleName)
			rows.push({
				name,
				email,
				organizationName,
				roleName,
				...(positionIndex < 0
					? {}
					: { position: columns[positionIndex] || null }),
				...(yearIndex < 0 ? {} : { experienceStartYear }),
			});
	}
	return errors.length ? { ok: false, errors } : { ok: true, rows };
}

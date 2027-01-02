import { describe, expect, test } from "vitest";
import {
	ORGANIZATION_CSV_COLUMNS,
	ORGANIZATION_CSV_SAMPLE_ROWS,
	organizationCsvSampleText,
	parseOrganizationCsv,
} from "./OrganizationCsvRow";

describe("parseOrganizationCsv", () => {
	test("accepts a UTF-8 BOM and quoted fields", () => {
		expect(
			parseOrganizationCsv(
				'\ufeff組織名,親の組織名\n"勤怠サービス",\n"開発","勤怠サービス"',
			),
		).toEqual({
			ok: true,
			rows: [
				{ name: "勤怠サービス", parentName: null },
				{ name: "開発", parentName: "勤怠サービス" },
			],
		});
	});
	const cases = [
		{
			name: "parses roots and children",
			text: "組織名,親の組織名\n勤怠サービス,\n開発,勤怠サービス",
			expected: {
				ok: true,
				rows: [
					{ name: "勤怠サービス", parentName: null },
					{ name: "開発", parentName: "勤怠サービス" },
				],
			},
		},
		{
			name: "rejects a missing header",
			text: "勤怠サービス,\n開発,勤怠サービス",
			errorLine: 1,
		},
		{
			name: "rejects columns other than the exact header",
			text: "組織名,親組織\n勤怠サービス,",
			errorLine: 1,
		},
		{
			name: "rejects an empty organization name",
			text: "組織名,親の組織名\n,",
			errorLine: 2,
		},
		{
			name: "rejects a parent not defined in the file",
			text: "組織名,親の組織名\n開発,存在しない親",
			errorLine: 2,
		},
		{
			name: "rejects duplicate organization names",
			text: "組織名,親の組織名\n勤怠サービス,\n勤怠サービス,",
			errorLine: 3,
		},
		{
			name: "rejects a parent cycle",
			text: "組織名,親の組織名\n開発,勤怠サービス\n勤怠サービス,開発",
			errorLine: 2,
		},
	];

	const quotedFieldCases = [
		{
			name: "keeps a comma inside a quoted organization name",
			text: '組織名,親の組織名\n"研究,開発",',
			expected: {
				ok: true,
				rows: [{ name: "研究,開発", parentName: null }],
			},
		},
		{
			name: "keeps a comma inside a quoted parent name",
			text: '組織名,親の組織名\n"研究,開発",\n開発,"研究,開発"',
			expected: {
				ok: true,
				rows: [
					{ name: "研究,開発", parentName: null },
					{ name: "開発", parentName: "研究,開発" },
				],
			},
		},
		{
			name: "unescapes a doubled quote inside a quoted field",
			text: '組織名,親の組織名\n"A ""B"" C",',
			expected: {
				ok: true,
				rows: [{ name: 'A "B" C', parentName: null }],
			},
		},
		{
			name: "still rejects an unquoted extra column",
			text: "組織名,親の組織名\n研究,開発,",
			errorLine: 2,
		},
		{
			name: "rejects an unterminated quoted field",
			text: '組織名,親の組織名\n"研究,開発,',
			errorLine: 2,
		},
	];

	for (const testCase of quotedFieldCases) {
		test(testCase.name, () => {
			const result = parseOrganizationCsv(testCase.text);
			if ("expected" in testCase) {
				expect(result).toEqual(testCase.expected);
			} else {
				expect(result.ok).toBe(false);
				if (!result.ok) {
					expect(
						result.errors.some((error) => error.line === testCase.errorLine),
					).toBe(true);
				}
			}
		});
	}

	for (const testCase of cases) {
		test(testCase.name, () => {
			const result = parseOrganizationCsv(testCase.text);
			if (testCase.expected) {
				expect(result).toEqual(testCase.expected);
			} else {
				expect(result.ok).toBe(false);
				if (!result.ok) {
					expect(
						result.errors.some((error) => error.line === testCase.errorLine),
					).toBe(true);
					expect(result.errors.every((error) => error.message.length > 0)).toBe(
						true,
					);
				}
			}
		});
	}
});

describe("organization CSV format guide", () => {
	test("reads a file whose header is the listed columns", () => {
		expect(
			parseOrganizationCsv(`${ORGANIZATION_CSV_COLUMNS.join(",")}\n`),
		).toEqual({ ok: true, rows: [] });
	});
	test("reads the sample file back as the sample rows", () => {
		expect(parseOrganizationCsv(organizationCsvSampleText())).toEqual({
			ok: true,
			rows: ORGANIZATION_CSV_SAMPLE_ROWS.map(([name, parentName]) => ({
				name,
				parentName: parentName === "" ? null : parentName,
			})),
		});
	});
});

import { describe, expect, it } from "vitest";
import {
	parseUserCsv,
	USER_CSV_COLUMNS,
	USER_CSV_SAMPLE_ROWS,
	userCsvSampleText,
} from "./UserCsvRow";

const header = "氏名,メール,所属の組織名,ロール名";

describe("parseUserCsv", () => {
	it.each([
		{
			name: "parses rows under the header",
			text: `${header}\n例 花子,staff1@example.com,業務支援部,相談担当`,
			ok: true,
		},
		{ name: "rejects a wrong header", text: "name,email", ok: false },
		{
			name: "rejects a row with the wrong column count",
			text: `${header}\n例 花子,staff1@example.com,業務支援部`,
			ok: false,
		},
		{
			name: "rejects an invalid email",
			text: `${header}\n例 花子,not-an-email,業務支援部,相談担当`,
			ok: false,
		},
		{
			name: "rejects a duplicated email",
			text: `${header}\n例 花子,a@example.com,業務支援部,相談担当\n例 三郎,a@example.com,業務支援部,相談担当`,
			ok: false,
		},
	])("$name", ({ text, ok }) => {
		expect(parseUserCsv(text).ok).toBe(ok);
	});
});

describe("user CSV format guide", () => {
	it("reads a file whose header is the listed columns", () => {
		expect(parseUserCsv(`${USER_CSV_COLUMNS.join(",")}\n`)).toEqual({
			ok: true,
			rows: [],
		});
	});
	it("reads the sample file back as the sample rows", () => {
		expect(parseUserCsv(userCsvSampleText())).toEqual({
			ok: true,
			rows: USER_CSV_SAMPLE_ROWS.map(
				([name, email, organizationName, roleName]) => ({
					name,
					email,
					organizationName,
					roleName,
				}),
			),
		});
	});
});

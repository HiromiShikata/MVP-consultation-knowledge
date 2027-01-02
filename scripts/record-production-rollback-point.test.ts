import { describe, expect, it } from "vitest";
import {
	bookmarkOf,
	existingTablesSql,
	rollbackTables,
	rowCountSql,
	summaryOf,
} from "./record-production-rollback-point.mjs";

describe("record-production-rollback-point", () => {
	it("reads the bookmark from time-travel info", () => {
		expect(bookmarkOf('{"bookmark":"00000001-abc"}')).toBe("00000001-abc");
	});

	it("fails when the bookmark is missing", () => {
		expect(() => bookmarkOf("{}")).toThrow("rollbackBookmarkMissing");
	});

	it("lists only the tables that exist in the row counts", () => {
		const sql = existingTablesSql(rollbackTables);
		for (const table of rollbackTables) expect(sql).toContain(`'${table}'`);
		expect(rowCountSql(["tenants", "users"])).toContain(
			"SELECT 'users' AS table_name",
		);
	});

	it("writes the bookmark, the restore command on the production environment and absent tables", () => {
		const text = summaryOf({
			database: "knowledge",
			bookmark: "00000001-abc",
			existing: ["tenants"],
			counts: [{ table_name: "tenants", row_count: 3 }],
		});
		expect(text).toContain("Bookmark: `00000001-abc`");
		expect(text).toContain("- tenants: 3 rows");
		expect(text).toContain("- users: absent");
		expect(text).toContain(
			"npx wrangler d1 time-travel restore knowledge --env production --bookmark=00000001-abc",
		);
	});
});

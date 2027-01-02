import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationFiles = readdirSync(resolve(process.cwd(), "migrations"))
	.filter((file) => file.endsWith(".sql"))
	.sort();

describe("attempt limit migration", () => {
	it("adds exactly one migration named 0022_, which creates the attempt limit table", () => {
		const added = migrationFiles.filter((file) => file.startsWith("0022_"));

		expect(added).toHaveLength(1);
		const sql = readFileSync(resolve(process.cwd(), "migrations", added[0]), "utf8");
		expect(sql).toContain("CREATE TABLE attempt_limit_windows");
	});
});

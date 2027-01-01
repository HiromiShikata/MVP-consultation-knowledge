import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationFiles = readdirSync(resolve(process.cwd(), "migrations"))
	.filter((file) => file.endsWith(".sql"))
	.sort();

const numberOf = (file: string): number => Number(file.slice(0, 4));

describe("attempt limit migration", () => {
	it("adds exactly one migration named 0022_ and no migration after it", () => {
		const added = migrationFiles.filter((file) => file.startsWith("0022_"));
		const later = migrationFiles.filter((file) => numberOf(file) > 22);

		expect(added).toHaveLength(1);
		expect(later).toHaveLength(0);
	});
});

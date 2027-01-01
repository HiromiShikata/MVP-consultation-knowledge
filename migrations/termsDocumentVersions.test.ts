import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const migrationNames = (): string[] =>
	readdirSync(new URL(".", import.meta.url))
		.filter((name) => name.endsWith(".sql"))
		.sort();

const applyMigrations = (database: DatabaseSync, names: string[]) => {
	for (const name of names) {
		database.exec(
			readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8"),
		);
	}
};

const termsBodies = (database: DatabaseSync) =>
	database
		.prepare(
			"SELECT kind, markdown_body AS markdownBody FROM terms_document_versions ORDER BY kind",
		)
		.all() as { kind: string; markdownBody: string }[];

describe("terms document versions migration", () => {
	test("applies every migration in order to a fresh database", () => {
		const database = new DatabaseSync(":memory:");
		try {
			database.exec("PRAGMA foreign_keys = ON");
			expect(() => applyMigrations(database, migrationNames())).not.toThrow();
		} finally {
			database.close();
		}
	});

	test("seeds one current version of each of the three documents", () => {
		const database = new DatabaseSync(":memory:");
		try {
			applyMigrations(database, migrationNames());
			expect(termsBodies(database).map((row) => row.kind)).toEqual([
				"privacyPolicy",
				"specifiedCommercialTransactions",
				"termsOfService",
			]);
		} finally {
			database.close();
		}
	});

	test("leaves no bracketed placeholder in any seeded body", () => {
		const database = new DatabaseSync(":memory:");
		try {
			applyMigrations(database, migrationNames());
			const placeholders = termsBodies(database).flatMap((row) =>
				row.markdownBody.match(/\[[^\]\n]*\]/g) ?? [],
			);
			expect(placeholders).toEqual([]);
		} finally {
			database.close();
		}
	});

	test("states the browser requirement for the specified commercial transactions notation", () => {
		const database = new DatabaseSync(":memory:");
		try {
			applyMigrations(database, migrationNames());
			const [row] = termsBodies(database).filter(
				(body) => body.kind === "specifiedCommercialTransactions",
			);
			expect(row?.markdownBody).toContain(
				"Google Chrome、Microsoft Edge、Safari の最新版",
			);
			expect(row?.markdownBody).toContain(
				"録音と画面の記録は、パソコンの Google Chrome か Microsoft Edge の最新版",
			);
		} finally {
			database.close();
		}
	});
});

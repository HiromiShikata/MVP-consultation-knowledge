import { spawnSync } from "node:child_process";
import {
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("seed", () => {
	it("executes the local seed with the approved registered data names", () => {
		const directory = mkdtempSync(join(tmpdir(), "knowledge-seed-test-"));
		try {
			const helper = join(directory, "wrangler");
			const sqlPath = join(directory, "seed.sql");
			writeFileSync(
				helper,
				[
					'import { readFileSync, writeFileSync } from "node:fs";',
					'const fileIndex = process.argv.indexOf("--file") + 1;',
					"writeFileSync(process.env.SEED_SQL_PATH, readFileSync(process.argv[fileIndex]));",
				].join("\n"),
			);
			symlinkSync(process.execPath, join(directory, "npx"));
			const result = spawnSync(
				process.execPath,
				[join(process.cwd(), "scripts/seed.mjs")],
				{
					cwd: directory,
					env: {
						...process.env,
						KNOWLEDGE_SEED_PASSWORD: "sample-password",
						SEED_SQL_PATH: sqlPath,
						PATH: `${directory}:${process.env.PATH}`,
					},
					encoding: "utf8",
				},
			);
			expect(result.status).toBe(0);
			expect(readFileSync(sqlPath, "utf8")).toContain(
				"'勤怠サービス', 'sample-kintai'",
			);
			expect(readFileSync(sqlPath, "utf8")).not.toContain(
				"勤怠サービス（見本）",
			);
			expect(readFileSync(sqlPath, "utf8")).not.toContain("（見本）");
		} finally {
			rmSync(directory, { recursive: true, force: true });
		}
	}, 120000);

	it("rejects an unset seed password before invoking the database command", () => {
		const result = spawnSync(
			process.execPath,
			[join(process.cwd(), "scripts/seed.mjs")],
			{
				env: { ...process.env, KNOWLEDGE_SEED_PASSWORD: "" },
				encoding: "utf8",
			},
		);
		expect(result.status).not.toBe(0);
		expect(`${result.stdout}${result.stderr}`).toContain(
			"KNOWLEDGE_SEED_PASSWORD is required",
		);
	});
});

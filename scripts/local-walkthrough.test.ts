import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("local walkthrough startup", () => {
	it.each([
		{ name: "without a password file or environment password", env: {} },
		{
			name: "with an empty password environment variable",
			env: { KNOWLEDGE_SEED_PASSWORD: "" },
		},
	])("reports the required password when started $name", ({ env }) => {
		const result = spawnSync(
			process.execPath,
			[join(process.cwd(), "scripts/local-walkthrough.mjs")],
			{
				env: { ...process.env, ...env, SAMPLE_PASSWORD_FILE: "" },
				encoding: "utf8",
			},
		);
		expect(result.status).not.toBe(0);
		expect(`${result.stdout}${result.stderr}`).toContain(
			"SAMPLE_PASSWORD_FILE or KNOWLEDGE_SEED_PASSWORD is required.",
		);
	});

	it("uses a password file before attempting the local target", () => {
		const directory = mkdtempSync(join(tmpdir(), "local-walkthrough-test-"));
		try {
			const passwordFile = join(directory, "password");
			writeFileSync(passwordFile, "sample-password\n");
			const result = spawnSync(
				process.execPath,
				[join(process.cwd(), "scripts/local-walkthrough.mjs")],
				{
					env: {
						...process.env,
						SAMPLE_PASSWORD_FILE: passwordFile,
						KNOWLEDGE_SEED_PASSWORD: "",
						LOCAL_BASE_URL: "http://127.0.0.1:1",
					},
					encoding: "utf8",
				},
			);
			expect(result.status).not.toBe(0);
			expect(`${result.stdout}${result.stderr}`).not.toContain(
				"SAMPLE_PASSWORD_FILE or KNOWLEDGE_SEED_PASSWORD is required.",
			);
			expect(`${result.stdout}${result.stderr}`).toContain("fetch failed");
		} finally {
			rmSync(directory, { recursive: true, force: true });
		}
	});
});

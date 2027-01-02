import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..");

function filesUnder(dir: string, pattern: RegExp): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (name === "node_modules" || name === "dist") return [];
		if (statSync(path).isDirectory()) return filesUnder(path, pattern);
		return pattern.test(name) ? [path] : [];
	});
}

describe("wrangler configuration files", () => {
	it("has no default wrangler.toml, wrangler.json or wrangler.jsonc at the root", () => {
		for (const name of ["wrangler.toml", "wrangler.json", "wrangler.jsonc"])
			expect(existsSync(join(root, name)), name).toBe(false);
	});

	it("keeps exactly the production and local configuration files", () => {
		const configs = readdirSync(root).filter((name) =>
			/^wrangler\..*\.toml$/.test(name),
		);
		expect(configs.sort()).toEqual([
			"wrangler.local.toml",
			"wrangler.production.toml",
		]);
	});

	it("names a config in every wrangler call in package.json scripts", () => {
		const scripts: Record<string, string> = JSON.parse(
			readFileSync(join(root, "package.json"), "utf8"),
		).scripts;
		for (const [name, command] of Object.entries(scripts)) {
			for (const segment of command.split(/&&|;|(?<![&])&(?![&])/)) {
				if (/(^|\s)wrangler\s/.test(`${segment.trim()} `))
					expect(segment, name).toContain("--config");
			}
		}
	});

	it("names a config in every wrangler call in scripts/ and e2e/", () => {
		const files = [
			...filesUnder(join(root, "scripts"), /\.(mjs|ts|js)$/),
			...filesUnder(join(root, "e2e"), /\.ts$/),
		];
		const calls = /\[\s*(?:"wrangler"|wrangler)\s*,[^\]]*\]/g;
		let seen = 0;
		for (const file of files) {
			if (file.endsWith("wrangler-config-files.test.ts")) continue;
			for (const match of readFileSync(file, "utf8").matchAll(calls)) {
				seen += 1;
				expect(match[0], file).toContain("--config");
			}
		}
		expect(seen).toBeGreaterThan(0);
	});
});

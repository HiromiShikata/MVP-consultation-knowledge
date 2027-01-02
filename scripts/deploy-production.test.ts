import { describe, expect, it } from "vitest";
import {
	D1_DATABASE_NAME,
	databaseIdFrom,
	runDeployProduction,
	temporaryConfigText,
} from "./deploy-production.mjs";

const CONFIG = "/repo/.wrangler.deploy.toml";
const PRODUCTION_TEXT = [
	'name = "mvp-consultation-knowledge"',
	"[[d1_databases]]",
	'database_name = "mvp-consultation-knowledge-apac"',
	'database_id = "replace-with-d1-database-id"',
	"[vars]",
	'AI_DAILY_NEURON_LIMIT = "9000"',
	"",
].join("\n");

function harness({
	env = { D1_DATABASE_ID: "real-id" },
	statuses = {} as Record<string, number>,
} = {}) {
	const calls: Array<{ command: string; args: string[] }> = [];
	const written: Array<{ path: string; text: string }> = [];
	const removed: string[] = [];
	const deps = {
		env,
		configPath: CONFIG,
		readText: () => PRODUCTION_TEXT,
		writeText: (path: string, text: string) => written.push({ path, text }),
		removeFile: (path: string) => removed.push(path),
		run: (command: string, args: string[]) => {
			calls.push({ command, args });
			const key =
				command === "vite"
					? "build"
					: args.includes("deploy")
						? "deploy"
						: "migrate";
			return statuses[key] ?? 0;
		},
	};
	return { deps, calls, written, removed };
}

describe("deploy:production", () => {
	it("builds, migrates the remote database, then deploys, using the temporary config", () => {
		const h = harness();
		runDeployProduction(h.deps);
		expect(h.calls.map((c) => `${c.command} ${c.args.join(" ")}`)).toEqual([
			"vite build",
			`wrangler --config ${CONFIG} d1 migrations apply ${D1_DATABASE_NAME} --remote`,
			`wrangler --config ${CONFIG} deploy`,
		]);
		expect(h.written).toEqual([
			{
				path: CONFIG,
				text: expect.stringContaining('database_id = "real-id"'),
			},
		]);
		expect(h.written[0].text).toContain('AI_DAILY_NEURON_LIMIT = "9000"');
	});

	it("does not deploy when the migration fails", () => {
		const h = harness({ statuses: { migrate: 1 } });
		expect(() => runDeployProduction(h.deps)).toThrow(
			"the Worker was not deployed",
		);
		expect(h.calls.map((c) => c.args)).not.toContainEqual(
			expect.arrayContaining(["deploy"]),
		);
		expect(h.calls).toHaveLength(2);
		expect(h.removed).toEqual([CONFIG]);
	});

	it("does not migrate or deploy when the build fails", () => {
		const h = harness({ statuses: { build: 1 } });
		expect(() => runDeployProduction(h.deps)).toThrow(
			"the Worker was not deployed",
		);
		expect(h.calls.map((c) => c.command)).toEqual(["vite"]);
		expect(h.removed).toEqual([CONFIG]);
	});

	it.each([
		["unset", {}],
		["blank", { D1_DATABASE_ID: "  " }],
		["the placeholder", { D1_DATABASE_ID: "replace-with-d1-database-id" }],
	])("refuses to start when the database ID is %s", (_, env) => {
		const h = harness({ env });
		expect(() => runDeployProduction(h.deps)).toThrow();
		expect(h.written).toEqual([]);
		expect(h.calls).toEqual([]);
		expect(h.removed).toEqual([]);
	});

	it("removes the temporary config after success", () => {
		const h = harness();
		runDeployProduction(h.deps);
		expect(h.removed).toEqual([CONFIG]);
	});

	it("rejects a production text without the placeholder line", () => {
		expect(() => temporaryConfigText('name = "x"\n', "real-id")).toThrow(
			"no placeholder database_id line",
		);
		expect(databaseIdFrom({ D1_DATABASE_ID: " real-id " })).toBe("real-id");
	});
});

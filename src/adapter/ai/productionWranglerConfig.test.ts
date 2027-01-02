import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { D1Database, Fetcher, R2Bucket } from "@cloudflare/workers-types";
import { describe, expect, it, vi } from "vitest";
import { createDeps } from "../../../worker";
import { reserveAiNeurons } from "./reserveAiNeurons";

const configText = readFileSync(
	fileURLToPath(new URL("../../../wrangler.production.toml", import.meta.url)),
	"utf8",
);

/** Reads the string values of one table header, such as [vars], from the file. */
function tableValues(header: string): Record<string, string> {
	const lines = configText.split("\n");
	const start = lines.indexOf(header);
	expect(start, `${header} is missing`).toBeGreaterThanOrEqual(0);
	const values: Record<string, string> = {};
	for (const line of lines.slice(start + 1)) {
		if (line.startsWith("[")) break;
		const match = line.match(/^([A-Za-z_]+)\s*=\s*"(.*)"\s*$/);
		if (match) values[match[1]] = match[2];
	}
	return values;
}

describe("wrangler configuration", () => {
	it("names the production database, bucket and AI binding", () => {
		expect(tableValues("[[d1_databases]]")).toMatchObject({
			binding: "DB",
			database_name: "mvp-consultation-knowledge-apac",
		});
		expect(tableValues("[[r2_buckets]]")).toMatchObject({
			binding: "OBJECTS",
			bucket_name: "mvp-consultation-knowledge-apac-objects",
		});
		expect(tableValues("[ai]")).toEqual({ binding: "AI" });
	});

	it("sets the production variables", () => {
		expect(tableValues("[vars]")).toEqual({
			AI_MODE: "workersAi",
			NODE_ENV: "production",
			AI_DAILY_NEURON_LIMIT: "0",
		});
	});

	it("builds the dependencies with its variables and a stub AI binding", () => {
		const env = {
			...tableValues("[vars]"),
			DB: {} as D1Database,
			OBJECTS: {} as R2Bucket,
			ASSETS: {} as Fetcher,
			AI: { run: vi.fn() },
		};
		expect(() =>
			createDeps(env as Parameters<typeof createDeps>[0]),
		).not.toThrow();
	});

	it("keeps AI calls refused while the daily limit is 0", async () => {
		const reserveNeuronBudget = vi.fn();
		const reserved = await reserveAiNeurons(
			{
				db: {} as D1Database,
				neurons: 1,
				now: "2027-01-01T00:00:00.000Z",
				limitSetting: tableValues("[vars]").AI_DAILY_NEURON_LIMIT,
			},
			{ reserveNeuronBudget: reserveNeuronBudget as never, logError: vi.fn() },
		);
		expect(reserved).toBe("unavailable");
		expect(reserveNeuronBudget).not.toHaveBeenCalled();
	});
});

describe("local wrangler configuration", () => {
	it("is never a production configuration", () => {
		const localText = readFileSync(
			fileURLToPath(new URL("../../../wrangler.local.toml", import.meta.url)),
			"utf8",
		);
		const nodeEnv = localText.match(/^NODE_ENV\s*=\s*"(.*)"\s*$/m)?.[1];
		expect(nodeEnv).not.toBe("production");
	});
});

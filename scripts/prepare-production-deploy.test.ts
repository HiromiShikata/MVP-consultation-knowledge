import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const script = join(import.meta.dirname, "prepare-production-deploy.mjs");
const template = `name = "dev-only"

[env.production]
name = "REPLACE_WITH_WORKER_NAME_AT_DEPLOY"
routes = [{ pattern = "REPLACE_WITH_APP_DOMAIN_AT_DEPLOY", custom_domain = true }]

[[env.production.d1_databases]]
binding = "DB"
database_name = "REPLACE_WITH_D1_NAME_AT_DEPLOY"
database_id = "REPLACE_WITH_D1_ID_AT_DEPLOY"

[[env.production.r2_buckets]]
binding = "OBJECTS"
bucket_name = "REPLACE_WITH_R2_BUCKET_AT_DEPLOY"
`;

const completeEnvironment = {
	CLOUDFLARE_WORKER_NAME: "knowledge-prod",
	APP_DOMAIN: "knowledge.example.com",
	CLOUDFLARE_D1_DATABASE_NAME: "knowledge",
	CLOUDFLARE_D1_DATABASE_ID: "0f0f-1",
	CLOUDFLARE_R2_BUCKET_NAME: "knowledge-objects",
	CLOUDFLARE_ACCOUNT_ID: "acc",
	APP_BASE_URL: "https://knowledge.example.com",
	SES_REGION: "ap-northeast-1",
	MAIL_FROM_ADDRESS: "no-reply@example.com",
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "980",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1078",
	PAID_PLAN_MONTHLY_RECORDING_MINUTES: "120",
	PAID_PLAN_MONTHLY_QUESTION_COUNT: "200",
	PAID_PLAN_STRIPE_PRICE_ID: "price_1",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_1",
	PAID_SIGN_UP_ENABLED: "true",
	CLOUDFLARE_VECTORIZE_INDEX_NAME: "knowledge-evidence",
};

let directory: string;
let path: string;

const run = (env: Record<string, string>) =>
	execFileAsync(process.execPath, [script, path], {
		env: { PATH: process.env.PATH ?? "", ...env },
	}).then(
		() => 0,
		(error: { code: number; stderr: string }) => ({
			code: error.code,
			stderr: error.stderr,
		}),
	);

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "prepare-production-"));
	path = join(directory, "wrangler.toml");
	await writeFile(path, template);
});

afterEach(async () => {
	await rm(directory, { recursive: true, force: true });
});

describe("prepare-production-deploy", () => {
	it("replaces every placeholder and writes the production variables", async () => {
		expect(await run(completeEnvironment)).toBe(0);
		const written = await readFile(path, "utf8");
		expect(written).not.toContain("REPLACE_WITH");
		expect(written).toContain('name = "knowledge-prod"');
		expect(written).toContain('pattern = "knowledge.example.com"');
		expect(written).toContain('database_id = "0f0f-1"');
		expect(written).toContain("[env.production.vars]");
		expect(written).toContain('AI_MODE = "workersAi"');
		expect(written).toContain('NODE_ENV = "production"');
		expect(written).toContain('APP_BASE_URL = "https://knowledge.example.com"');
		expect(written).not.toContain("STRIPE_SECRET_KEY");
	});

	it("stops before writing when a required variable is missing", async () => {
		const { PAID_PLAN_STRIPE_PRICE_ID: _omitted, ...environment } =
			completeEnvironment;
		const result = await run(environment);
		expect(result).toEqual(expect.objectContaining({ code: 1 }));
		expect((result as { stderr: string }).stderr).toContain(
			"PAID_PLAN_STRIPE_PRICE_ID",
		);
		expect(await readFile(path, "utf8")).toBe(template);
	});

	it("refuses a second run on the same file", async () => {
		expect(await run(completeEnvironment)).toBe(0);
		const second = await run(completeEnvironment);
		expect(second).toEqual(expect.objectContaining({ code: 1 }));
	});
});

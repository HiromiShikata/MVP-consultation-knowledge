import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	productionBindingNamesOf,
	productionEnvironmentFindings,
} from "./check-production-environment.mjs";
import { paidSignUpRequiredDeployVariableNames } from "./required-worker-environment.mjs";

const execFileAsync = promisify(execFile);
const prepareScript = join(
	import.meta.dirname,
	"prepare-production-deploy.mjs",
);
const repositoryRoot = join(import.meta.dirname, "..");
const wranglerTomlPath = join(repositoryRoot, "wrangler.toml");
const deployWorkflowPath = join(
	repositoryRoot,
	".github",
	"workflows",
	"deploy.yml",
);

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

[[env.production.vectorize]]
binding = "EVIDENCE_VECTORS"
index_name = "REPLACE_WITH_VECTORIZE_INDEX_AT_DEPLOY"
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
	AI_DAILY_NEURON_LIMIT: "1000",
};

let directory: string;
let path: string;

const runPrepare = (env: Record<string, string>) =>
	execFileAsync(process.execPath, [prepareScript, path], {
		env: { PATH: process.env.PATH ?? "", ...env },
	}).then(
		() => ({ code: 0, stderr: "" }),
		(error: { code: number; stderr: string }) => ({
			code: error.code,
			stderr: error.stderr,
		}),
	);

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "evidence-vectorize-"));
	path = join(directory, "wrangler.toml");
	await writeFile(path, template);
});

afterEach(async () => {
	await rm(directory, { recursive: true, force: true });
});

describe("prepare-production-deploy with the Vectorize index name", () => {
	it("writes the index name into the production Vectorize binding when paid sign-up is on", async () => {
		const result = await runPrepare({
			...completeEnvironment,
			PAID_SIGN_UP_ENABLED: "true",
			CLOUDFLARE_VECTORIZE_INDEX_NAME: "knowledge-evidence",
		});
		expect(result.code).toBe(0);
		const prepared = await readFile(path, "utf8");
		expect(prepared).toContain('binding = "EVIDENCE_VECTORS"');
		expect(prepared).toContain('index_name = "knowledge-evidence"');
		expect(prepared).not.toContain("REPLACE_WITH_VECTORIZE_INDEX_AT_DEPLOY");
	});

	it.each(["true", "1", "invited"])(
		"stops with exit 1 and names CLOUDFLARE_VECTORIZE_INDEX_NAME when paid sign-up is %s and the name is missing",
		async (switchValue) => {
			const result = await runPrepare({
				...completeEnvironment,
				PAID_SIGN_UP_ENABLED: switchValue,
			});
			expect(result.code).toBe(1);
			expect(result.stderr).toContain("CLOUDFLARE_VECTORIZE_INDEX_NAME");
		},
	);

	it("removes the Vectorize binding block when paid sign-up is off and the name is unset", async () => {
		const result = await runPrepare({
			...completeEnvironment,
			PAID_SIGN_UP_ENABLED: "false",
		});
		expect(result.code).toBe(0);
		const prepared = await readFile(path, "utf8");
		expect(prepared).not.toContain("[[env.production.vectorize]]");
		expect(prepared).not.toContain("EVIDENCE_VECTORS");
	});
});

describe("production environment check for the Vectorize binding", () => {
	const bindingsWithoutVectorize = ["DB", "OBJECTS", "AI"];

	it("reports binding:EVIDENCE_VECTORS as missing when paid sign-up is on and the binding is absent", () => {
		const findings = productionEnvironmentFindings({
			secretNames: [],
			deployVariables: { PAID_SIGN_UP_ENABLED: "true" },
			bindingNames: bindingsWithoutVectorize,
			customDomain: "knowledge.example.com",
		});
		expect(findings.missing).toContain("binding:EVIDENCE_VECTORS");
	});

	it("does not require binding:EVIDENCE_VECTORS when paid sign-up is off", () => {
		const findings = productionEnvironmentFindings({
			secretNames: [],
			deployVariables: { PAID_SIGN_UP_ENABLED: "false" },
			bindingNames: bindingsWithoutVectorize,
			customDomain: "knowledge.example.com",
		});
		expect(findings.missing).not.toContain("binding:EVIDENCE_VECTORS");
	});

	it("reads EVIDENCE_VECTORS from the production section of wrangler.toml", () => {
		expect(productionBindingNamesOf(template)).toContain("EVIDENCE_VECTORS");
	});
});

describe("deploy configuration for the Vectorize index", () => {
	it("requires CLOUDFLARE_VECTORIZE_INDEX_NAME when paid sign-up is enabled", () => {
		expect(paidSignUpRequiredDeployVariableNames).toContain(
			"CLOUDFLARE_VECTORIZE_INDEX_NAME",
		);
	});

	it("declares no top-level Vectorize binding in wrangler.toml", () => {
		const toml = readFileSync(wranglerTomlPath, "utf8");
		expect(toml).not.toMatch(/^\[\[vectorize\]\]/m);
	});

	it("declares the EVIDENCE_VECTORS binding in the production environment with the deploy placeholder", () => {
		const toml = readFileSync(wranglerTomlPath, "utf8");
		expect(toml).toContain("[[env.production.vectorize]]");
		expect(toml).toContain('binding = "EVIDENCE_VECTORS"');
		expect(toml).toContain(
			'index_name = "REPLACE_WITH_VECTORIZE_INDEX_AT_DEPLOY"',
		);
	});

	it("passes the index name from the GitHub variable to the prepare step", () => {
		const workflow = readFileSync(deployWorkflowPath, "utf8");
		expect(workflow).toContain(
			'CLOUDFLARE_VECTORIZE_INDEX_NAME: "${{ vars.CLOUDFLARE_VECTORIZE_INDEX_NAME }}"',
		);
	});
});

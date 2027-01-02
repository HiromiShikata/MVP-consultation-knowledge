import { describe, expect, it } from "vitest";
import {
	productionBindingNamesOf,
	productionCustomDomainOf,
	productionEnvironmentFindings,
	productionVariablesOf,
	productionWorkerNameOf,
	readRegisteredSecrets,
	tomlSections,
} from "./check-production-environment.mjs";

const productionToml = `name = "dev-only"
[[d1_databases]]
binding = "DB"

[env.production]
name = "knowledge-prod"
routes = [{ pattern = "knowledge.example.com", custom_domain = true }]

[[env.production.d1_databases]]
binding = "DB"
database_name = "knowledge"
database_id = "0000"

[[env.production.r2_buckets]]
binding = "OBJECTS"
bucket_name = "objects"

[env.production.ai]
binding = "AI"

[env.production.vars]
NODE_ENV = "production"
AI_MODE = "workersAi"
APP_BASE_URL = "https://knowledge.example.com"
SES_REGION = "ap-northeast-1"
MAIL_FROM_ADDRESS = "no-reply@example.com"
PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN = "980"
PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN = "1078"
PAID_PLAN_MONTHLY_RECORDING_MINUTES = "120"
PAID_PLAN_MONTHLY_QUESTION_COUNT = "200"
PAID_PLAN_STRIPE_PRICE_ID = "price_1"
PAID_PLAN_STRIPE_TAX_RATE_ID = "txr_1"
PAID_SIGN_UP_ENABLED = "true"
AI_DAILY_NEURON_LIMIT = "9000"
CLOUDFLARE_VECTORIZE_INDEX_NAME = "knowledge-evidence"
`;

const paidSecrets = [
	"SECRET_ENCRYPTION_KEY",
	"CODE_HASH_KEY",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"OPERATOR_EMAIL",
	"STRIPE_SECRET_KEY",
	"STRIPE_WEBHOOK_SECRET",
];

describe("production section readers", () => {
	it("reads the Worker name, custom domain, variables and bindings of [env.production] only", () => {
		expect(productionWorkerNameOf(productionToml)).toBe("knowledge-prod");
		expect(productionCustomDomainOf(productionToml)).toBe(
			"knowledge.example.com",
		);
		expect(productionVariablesOf(productionToml).AI_MODE).toBe("workersAi");
		expect(productionVariablesOf(productionToml).SES_REGION).toBe(
			"ap-northeast-1",
		);
		expect(productionBindingNamesOf(productionToml).sort()).toEqual([
			"AI",
			"DB",
			"OBJECTS",
		]);
	});

	it("throws when the production section has no name", () => {
		expect(() => productionWorkerNameOf('name = "dev-only"\n')).toThrow(
			"[env.production]",
		);
	});

	it("splits tables and array tables into sections", () => {
		expect(tomlSections(productionToml).map((item) => item.header)).toContain(
			"[env.production.vars]",
		);
	});
});

describe("productionEnvironmentFindings", () => {
	const deployVariables = productionVariablesOf(productionToml);
	const bindingNames = [
		...productionBindingNamesOf(productionToml),
		"EVIDENCE_VECTORS",
	];
	const customDomain = productionCustomDomainOf(productionToml);

	it("passes when every value and secret is present", () => {
		const findings = productionEnvironmentFindings({
			secretNames: [...paidSecrets, "SECRET_ENCRYPTION_KEY"],
			deployVariables,
			bindingNames,
			customDomain,
		});
		expect(findings).toEqual({
			paidSignUpEnabled: true,
			missing: [],
			conflicting: [],
			invalid: [],
		});
	});

	it("reports a missing secret, a missing binding and a missing variable", () => {
		const { APP_BASE_URL: _omitted, ...withoutBaseUrl } = deployVariables;
		const findings = productionEnvironmentFindings({
			secretNames: ["SECRET_ENCRYPTION_KEY"],
			deployVariables: withoutBaseUrl,
			bindingNames: ["DB"],
			customDomain,
		});
		expect(findings.missing).toContain("APP_BASE_URL");
		expect(findings.missing).toContain("CODE_HASH_KEY");
		expect(findings.missing).toContain("binding:OBJECTS");
		expect(findings.missing).toContain("binding:AI");
	});

	it("reports a variable that is also registered as a secret", () => {
		const findings = productionEnvironmentFindings({
			secretNames: [...paidSecrets, "SES_REGION"],
			deployVariables,
			bindingNames,
			customDomain,
		});
		expect(findings.conflicting).toEqual(["SES_REGION"]);
	});

	it("rejects a malformed price or an APP_BASE_URL that does not match the domain", () => {
		const findings = productionEnvironmentFindings({
			secretNames: [...paidSecrets],
			deployVariables: {
				...deployVariables,
				PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "9.8",
				APP_BASE_URL: "https://other.example.com",
			},
			bindingNames,
			customDomain,
		});
		expect(findings.invalid).toEqual(
			expect.arrayContaining([
				"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
				"APP_BASE_URL",
			]),
		);
	});

	it("rejects the fixture AI mode and a non-production NODE_ENV", () => {
		const findings = productionEnvironmentFindings({
			secretNames: [...paidSecrets],
			deployVariables: { ...deployVariables, AI_MODE: "fixture", NODE_ENV: "" },
			bindingNames,
			customDomain,
		});
		expect(findings.invalid).toEqual(
			expect.arrayContaining(["AI_MODE", "NODE_ENV"]),
		);
	});

	it("requires AI_DAILY_NEURON_LIMIT only while paid sign-up is on", () => {
		const { AI_DAILY_NEURON_LIMIT: _limit, ...withoutLimit } = deployVariables;
		const onFindings = productionEnvironmentFindings({
			secretNames: [...paidSecrets, "SECRET_ENCRYPTION_KEY"],
			deployVariables: withoutLimit,
			bindingNames,
			customDomain,
		});
		expect(onFindings.missing).toEqual(["AI_DAILY_NEURON_LIMIT"]);
		const offFindings = productionEnvironmentFindings({
			secretNames: ["SECRET_ENCRYPTION_KEY"],
			deployVariables: {
				...withoutLimit,
				PAID_SIGN_UP_ENABLED: "false",
			},
			bindingNames,
			customDomain,
		});
		expect(offFindings.missing).not.toContain("AI_DAILY_NEURON_LIMIT");
	});

	it("requires the invited list when the switch is invited", () => {
		const findings = productionEnvironmentFindings({
			secretNames: [...paidSecrets],
			deployVariables: { ...deployVariables, PAID_SIGN_UP_ENABLED: "invited" },
			bindingNames,
			customDomain,
		});
		expect(findings.missing).toEqual(["PAID_SIGN_UP_INVITED_EMAILS"]);
	});
});

describe("readRegisteredSecrets", () => {
	it("returns the registered secret names and an empty list for a Worker not yet deployed", async () => {
		const calls: string[] = [];
		const fetchFunction = async (url: string) => {
			calls.push(url);
			return new Response(
				JSON.stringify({ result: [{ name: "SECRET_ENCRYPTION_KEY" }] }),
				{ status: 200 },
			);
		};
		expect(
			await readRegisteredSecrets({
				fetchFunction,
				token: "t",
				accountId: "acc",
				scriptName: "knowledge-prod",
			}),
		).toEqual(["SECRET_ENCRYPTION_KEY"]);
		expect(calls[0]).toBe(
			"https://api.cloudflare.com/client/v4/accounts/acc/workers/scripts/knowledge-prod/secrets",
		);

		const notDeployed = async () =>
			new Response(JSON.stringify({ errors: [{ code: 10007 }] }), {
				status: 404,
			});
		expect(
			await readRegisteredSecrets({
				fetchFunction: notDeployed,
				token: "t",
				accountId: "acc",
				scriptName: "knowledge-prod",
			}),
		).toEqual([]);
	});
});

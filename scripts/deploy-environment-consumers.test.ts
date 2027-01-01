import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readPaidSignUpConfig } from "../src/adapter/config/paidSignUpConfig";
import {
	alwaysRequiredEnvironmentNames,
	paidSignUpRequiredEnvironmentNames,
	requiredDeployVariableNames,
	requiredDeploySecretNames,
} from "./required-worker-environment.mjs";
import { productionBindingNamesOf } from "./check-production-environment.mjs";

const root = join(import.meta.dirname, "..");

const workerSourceText = () => {
	const files = execFileSync("git", ["ls-files", "worker.ts", "src"], {
		cwd: root,
		encoding: "utf8",
	})
		.split("\n")
		.filter(
			(file) =>
				/\.(ts|tsx)$/.test(file) && !/\.(test|stories)\.(ts|tsx)$/.test(file),
		);
	return [
		readFileSync(join(root, "worker.ts"), "utf8"),
		...files
			.filter((file) => file !== "worker.ts")
			.map((file) => readFileSync(join(root, file), "utf8")),
	].join("\n");
};

const paidEnvironment = {
	PAID_SIGN_UP_ENABLED: "true",
	APP_BASE_URL: "https://knowledge.example.com",
	STRIPE_SECRET_KEY: "sk",
	STRIPE_WEBHOOK_SECRET: "whsec",
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "980",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1078",
	PAID_PLAN_MONTHLY_RECORDING_MINUTES: "120",
	PAID_PLAN_MONTHLY_QUESTION_COUNT: "200",
	PAID_PLAN_STRIPE_PRICE_ID: "price_1",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_1",
};

describe("paid sign-up reader and the required list agree", () => {
	it("reads a plan only when every listed paid value is present", () => {
		expect(readPaidSignUpConfig(paidEnvironment)?.plans[0]).toEqual(
			expect.objectContaining({
				monthlyRecordingMinutes: 120,
				monthlyQuestionCount: 200,
			}),
		);
		for (const name of paidSignUpRequiredEnvironmentNames) {
			const { [name]: _removed, ...without } = paidEnvironment as Record<
				string,
				string
			>;
			expect(() => readPaidSignUpConfig(without)).toThrow(name);
		}
	});
});

// Names the deploy requires that no Worker source reads yet. Each one is a gap
// the wiring of the mail, SES and code-hash adapters must close. The test fails
// when a listed name starts being read, so this list can only shrink.
const notYetReadByWorker = [
	"CODE_HASH_KEY",
	"SES_REGION",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"MAIL_FROM_ADDRESS",
	"OPERATOR_EMAIL",
];

describe("every name the deploy requires is read by the Worker code", () => {
	const source = workerSourceText();
	const deployRequired = [
		...new Set([
			...alwaysRequiredEnvironmentNames,
			...paidSignUpRequiredEnvironmentNames,
			...requiredDeployVariableNames,
			...requiredDeploySecretNames(true),
		]),
	];
	for (const name of deployRequired) {
		const read = new RegExp(`\\b${name}\\b`).test(source);
		if (notYetReadByWorker.includes(name))
			it(`${name} is still unread, so it stays on the known-gap list`, () => {
				expect(read).toBe(false);
			});
		else
			it(`${name} is referenced by the Worker source`, () => {
				expect(read).toBe(true);
			});
	}
});

describe("Worker bindings are declared in the production environment", () => {
	it("declares every binding the Worker type reads", () => {
		const workerSource = readFileSync(join(root, "worker.ts"), "utf8");
		const bindingsBlock = /type Bindings = \{([\s\S]*?)\};/.exec(workerSource);
		expect(bindingsBlock).not.toBeNull();
		const declared = [
			...(bindingsBlock?.[1] ?? "").matchAll(/^\s*([A-Z_]+)\??:/gm),
		]
			.map((match) => match[1])
			.filter((name) => !["AI_MODE", "NODE_ENV"].includes(name));
		const production = productionBindingNamesOf(
			readFileSync(join(root, "wrangler.toml"), "utf8"),
		);
		for (const name of declared) expect(production).toContain(name);
	});
});

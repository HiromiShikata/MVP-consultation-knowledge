import type { D1Database } from "@cloudflare/workers-types";
import type { R2BucketObjectLike } from "../../repository/r2/R2ObjectStorage";
import { describe, expect, it } from "vitest";
import {
	alwaysRequiredEnvironmentNames,
	paidSignUpRequiredEnvironmentNames,
} from "../../../../scripts/required-worker-environment.mjs";
import { DAILY_NEURON_LIMIT } from "../../ai/workersAiNeuronBudget";
import { encodeBase64Url } from "../../identity/encoding";
import { paidDepsOf, type KnowledgeExtraDeps } from "../rest/featureDeps";
import {
	createKnowledgeExtraDeps,
	dailyNeuronLimitOf,
	type KnowledgeWorkerEnvironment,
} from "./createKnowledgeExtraDeps";

const now = new Date("2026-12-31T00:00:00.000Z");
const fakeDb = {} as unknown as D1Database;
const fakeBucket = {} as unknown as R2BucketObjectLike;
const base64UrlKey = () =>
	encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));

const mailAndKeyEnv = () => ({
	SECRET_ENCRYPTION_KEY: base64UrlKey(),
	SES_REGION: "ap-northeast-1",
	SES_ACCESS_KEY_ID: "test-access-key-id",
	SES_SECRET_ACCESS_KEY: "test-secret-access-key",
	MAIL_FROM_ADDRESS: "noreply@example.com",
	APP_BASE_URL: "https://knowledge.example.com",
});

const paidEnv = (): KnowledgeWorkerEnvironment => ({
	DB: fakeDb,
	OBJECTS: fakeBucket,
	...mailAndKeyEnv(),
	CODE_HASH_KEY: base64UrlKey(),
	OPERATOR_EMAIL: "operator@example.com",
	PAID_SIGN_UP_ENABLED: "true",
	AI_DAILY_NEURON_LIMIT: "9000",
	APP_BASE_URL: "https://knowledge.example.com",
	STRIPE_SECRET_KEY: "stripe-test-secret-value",
	STRIPE_WEBHOOK_SECRET: "stripe-test-webhook-value",
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "980",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1078",
	PAID_PLAN_MONTHLY_RECORDING_MINUTES: "120",
	PAID_PLAN_MONTHLY_QUESTION_COUNT: "200",
	PAID_PLAN_STRIPE_PRICE_ID: "price_test",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_test",
});

describe("createKnowledgeExtraDeps", () => {
	it("returns undefined when no new variable is set", async () => {
		expect(
			await createKnowledgeExtraDeps({ DB: fakeDb, OBJECTS: fakeBucket }, now),
		).toBeUndefined();
	});

	it("names each missing value when paid sign-up is on, and never prints a value", async () => {
		const names = [
			...alwaysRequiredEnvironmentNames,
			...paidSignUpRequiredEnvironmentNames,
		];
		for (const name of names) {
			const env = { ...paidEnv() } as Record<string, string | undefined>;
			delete env[name];
			const error = await createKnowledgeExtraDeps(
				env as KnowledgeWorkerEnvironment,
				now,
			).catch((reason: unknown) => reason);
			expect(error).toBeInstanceOf(Error);
			const message = (error as Error).message;
			expect(message).toContain(name);
			for (const value of Object.values(paidEnv()))
				if (typeof value === "string" && value.length > 0)
					expect(message).not.toContain(value);
		}
	});

	it("names PAID_SIGN_UP_INVITED_EMAILS when sign-up is invited-only and the list is missing", async () => {
		const error = await createKnowledgeExtraDeps(
			{ ...paidEnv(), PAID_SIGN_UP_ENABLED: "invited" },
			now,
		).catch((reason: unknown) => reason);
		expect((error as Error).message).toContain("PAID_SIGN_UP_INVITED_EMAILS");
	});

	it("returns undefined when every mail and key value is set but paid sign-up is off", async () => {
		const extra = await createKnowledgeExtraDeps(
			{
				...paidEnv(),
				PAID_SIGN_UP_ENABLED: undefined,
			},
			now,
		);
		expect(extra).toBeUndefined();
	});

	it("returns undefined when paid sign-up is off and only part of the mail values is set", async () => {
		const extra = await createKnowledgeExtraDeps(
			{ DB: fakeDb, OBJECTS: fakeBucket, SES_REGION: "ap-northeast-1" },
			now,
		);
		expect(extra).toBeUndefined();
	});

	it("returns undefined when paid sign-up is switched off with false or 0", async () => {
		for (const value of ["false", "0"]) {
			const extra = await createKnowledgeExtraDeps(
				{ ...paidEnv(), PAID_SIGN_UP_ENABLED: value },
				now,
			);
			expect(extra).toBeUndefined();
		}
	});

	it("builds every paid part when the paid sign-up variables are all set", async () => {
		const extra = await createKnowledgeExtraDeps(paidEnv(), now);
		const paid = paidDepsOf(extra as KnowledgeExtraDeps);
		expect(paid).not.toBeNull();
		expect(paid?.identity).toEqual(
			expect.objectContaining({
				identityProviders: expect.any(Object),
				secretCipher: expect.any(Object),
				oidcGateway: expect.any(Object),
				samlGateway: expect.any(Object),
			}),
		);
		expect(paid?.accountSecurity).toBeDefined();
		expect(typeof paid?.hashCode).toBe("function");
		expect(paid?.paidSignUp?.signUp).toBeDefined();
		expect(paid?.paidSignUp?.billing).toBeDefined();
		expect(paid?.audit).toEqual(
			expect.objectContaining({
				auditLogs: expect.any(Object),
				dataExports: expect.any(Object),
				tenantData: expect.any(Object),
				objectStorage: expect.any(Object),
			}),
		);
		expect(paid?.operatorErrors.operatorEmail).toBe("operator@example.com");
		expect(paid?.plans).toHaveLength(1);
		expect(paid?.invitedOnly).toBe(false);
	});
});

describe("dailyNeuronLimitOf", () => {
	const cases: { value: string | undefined; expected: number | "throws" }[] = [
		{ value: undefined, expected: DAILY_NEURON_LIMIT },
		{ value: "", expected: DAILY_NEURON_LIMIT },
		{ value: "1200", expected: 1200 },
		{ value: "0", expected: "throws" },
		{ value: "-1", expected: "throws" },
		{ value: "1.5", expected: "throws" },
		{ value: "abc", expected: "throws" },
	];
	it.each(cases)("reads $value as $expected", ({ value, expected }) => {
		const read = () => dailyNeuronLimitOf({ AI_DAILY_NEURON_LIMIT: value });
		if (expected === "throws") expect(read).toThrow("AI_DAILY_NEURON_LIMIT");
		else expect(read()).toBe(expected);
	});
});

describe("AI_DAILY_NEURON_LIMIT in createKnowledgeExtraDeps", () => {
	it.each([
		{ name: "missing", value: undefined },
		{ name: "empty", value: "" },
	])(
		"C1: rejects with a message naming AI_DAILY_NEURON_LIMIT when it is $name and paid sign-up is on",
		async ({ value }) => {
			const env = { ...paidEnv(), AI_DAILY_NEURON_LIMIT: value };
			const error = await createKnowledgeExtraDeps(
				env as KnowledgeWorkerEnvironment,
				now,
			).catch((reason: unknown) => reason);
			expect(error).toBeInstanceOf(Error);
			expect((error as Error).message).toContain(
				"AI_DAILY_NEURON_LIMIT is missing",
			);
		},
	);

	it("C2: does not reject for AI_DAILY_NEURON_LIMIT when it is a valid positive whole number and paid sign-up is on", async () => {
		const error = await createKnowledgeExtraDeps(
			{ ...paidEnv(), AI_DAILY_NEURON_LIMIT: "9000" },
			now,
		).catch((reason: unknown) => reason);
		expect(error instanceof Error ? error.message : "resolved").not.toContain(
			"AI_DAILY_NEURON_LIMIT is missing",
		);
	});

	it.each([
		{ name: "absent", value: undefined },
		{ name: "empty", value: "" },
	])(
		"C3: returns undefined without throwing when AI_DAILY_NEURON_LIMIT is $name and paid sign-up is off",
		async ({ value }) => {
			const env = {
				...paidEnv(),
				PAID_SIGN_UP_ENABLED: undefined,
				AI_DAILY_NEURON_LIMIT: value,
			};
			await expect(
				createKnowledgeExtraDeps(env as KnowledgeWorkerEnvironment, now),
			).resolves.toBeUndefined();
		},
	);

	it.each(["false", "0"])(
		"C3: returns undefined without throwing when AI_DAILY_NEURON_LIMIT is absent and PAID_SIGN_UP_ENABLED is %j",
		async (flag) => {
			const { AI_DAILY_NEURON_LIMIT: _absent, ...withoutLimit } = {
				...paidEnv(),
			} as KnowledgeWorkerEnvironment;
			await expect(
				createKnowledgeExtraDeps(
					{ ...withoutLimit, PAID_SIGN_UP_ENABLED: flag },
					now,
				),
			).resolves.toBeUndefined();
		},
	);
});

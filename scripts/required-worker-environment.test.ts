import { describe, expect, it } from "vitest";
import {
	alwaysRequiredEnvironmentNames,
	missingRequiredEnvironmentNames,
	paidSignUpRequiredAiEnvironmentNames,
	paidSignUpRequiredEnvironmentNames,
	requiredDeployVariableNames,
	optionalDeployVariableNames,
	requiredDeploySecretNames,
} from "./required-worker-environment.mjs";

const allAlways = [...alwaysRequiredEnvironmentNames];
const allPaid = [...paidSignUpRequiredEnvironmentNames];

describe("missingRequiredEnvironmentNames", () => {
	const allPaidWithAi = [...allPaid, ...paidSignUpRequiredAiEnvironmentNames];
	it.each([
		{
			name: "reports nothing when every always-required name is registered",
			registeredNames: allAlways,
			paidSignUpEnabled: false,
			expected: [],
		},
		{
			name: "reports each always-required name that is not registered, in definition order",
			registeredNames: [
				...allAlways.filter((n) => n !== "CODE_HASH_KEY"),
				...allPaidWithAi,
			],
			paidSignUpEnabled: true,
			expected: ["CODE_HASH_KEY"],
		},
		{
			name: "does not require paid names while paid sign-up is off",
			registeredNames: allAlways,
			paidSignUpEnabled: false,
			expected: [],
		},
		{
			name: "requires no name at all while paid sign-up is off, even when none is registered",
			registeredNames: [],
			paidSignUpEnabled: false,
			expected: [],
		},
		{
			name: "requires every paid name while paid sign-up is on",
			registeredNames: allAlways,
			paidSignUpEnabled: true,
			expected: allPaidWithAi,
		},
		{
			name: "requires the invited email secret for invited sign-up",
			registeredNames: allAlways,
			paidSignUpEnabled: "invited" as never,
			expected: [...allPaidWithAi, "PAID_SIGN_UP_INVITED_EMAILS"],
		},
		{
			name: "reports a missing paid name only when paid sign-up is on",
			registeredNames: [...allAlways, ...allPaidWithAi.slice(1)],
			paidSignUpEnabled: true,
			expected: [allPaidWithAi[0]],
		},
	])("$name", ({ registeredNames, paidSignUpEnabled, expected }) => {
		expect(
			missingRequiredEnvironmentNames({ registeredNames, paidSignUpEnabled }),
		).toEqual(expected);
	});

	it("no longer requires the Resend key", () => {
		expect(allAlways).not.toContain("RESEND_API_KEY");
		expect(allAlways).toEqual(
			expect.arrayContaining([
				"SES_REGION",
				"SES_ACCESS_KEY_ID",
				"SES_SECRET_ACCESS_KEY",
			]),
		);
	});
});

describe("deployment environment contract", () => {
	it("names every deploy variable and optional feature variables", () => {
		expect([...requiredDeployVariableNames]).toEqual([
			"APP_BASE_URL",
			"SES_REGION",
			"MAIL_FROM_ADDRESS",
			"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
			"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
			"PAID_PLAN_MONTHLY_RECORDING_MINUTES",
			"PAID_PLAN_MONTHLY_QUESTION_COUNT",
			"PAID_PLAN_STRIPE_PRICE_ID",
			"PAID_PLAN_STRIPE_TAX_RATE_ID",
		]);
		expect([...optionalDeployVariableNames]).toEqual(["PAID_SIGN_UP_ENABLED"]);
	});

	it("requires secrets only when paid sign-up is enabled", () => {
		expect(requiredDeploySecretNames(false)).toEqual([]);
		expect(requiredDeploySecretNames(true)).toEqual([
			"SECRET_ENCRYPTION_KEY",
			"CODE_HASH_KEY",
			"SES_ACCESS_KEY_ID",
			"SES_SECRET_ACCESS_KEY",
			"OPERATOR_EMAIL",
			"STRIPE_SECRET_KEY",
			"STRIPE_WEBHOOK_SECRET",
		]);
	});
});

describe("paid sign-up flag values match the worker", () => {
	it.each(["false", "0", "", "no", false])(
		"treats %j as disabled, so no secret or paid name is required",
		(value) => {
			expect(requiredDeploySecretNames(value as never)).toEqual([]);
			expect(
				missingRequiredEnvironmentNames({
					registeredNames: [],
					paidSignUpEnabled: value as never,
				}),
			).toEqual([]);
		},
	);
	it.each(["true", "1", true])(
		"treats %j as enabled, as the worker does",
		(value) => {
			expect(requiredDeploySecretNames(value as never)).toContain(
				"STRIPE_SECRET_KEY",
			);
			expect(
				missingRequiredEnvironmentNames({
					registeredNames: [],
					paidSignUpEnabled: value as never,
				}),
			).toContain("STRIPE_SECRET_KEY");
		},
	);
	it("adds the invited secret only for invited", () => {
		expect(requiredDeploySecretNames("invited" as never)).toContain(
			"PAID_SIGN_UP_INVITED_EMAILS",
		);
		expect(requiredDeploySecretNames("true" as never)).not.toContain(
			"PAID_SIGN_UP_INVITED_EMAILS",
		);
	});
});

describe("AI_DAILY_NEURON_LIMIT is required only while paid sign-up is on", () => {
	it.each([
		{
			name: "C1: reports AI_DAILY_NEURON_LIMIT when paid sign-up is on and it is not registered",
			paidSignUpEnabled: "true",
			registeredNames: [...allAlways, ...allPaid],
			expected: ["AI_DAILY_NEURON_LIMIT"],
		},
		{
			name: "C1: reports AI_DAILY_NEURON_LIMIT for the invited mode too",
			paidSignUpEnabled: "invited",
			registeredNames: [
				...allAlways,
				...allPaid,
				"PAID_SIGN_UP_INVITED_EMAILS",
			],
			expected: ["AI_DAILY_NEURON_LIMIT"],
		},
		{
			name: "C1: reports AI_DAILY_NEURON_LIMIT for the value 1 as well",
			paidSignUpEnabled: "1",
			registeredNames: [...allAlways, ...allPaid],
			expected: ["AI_DAILY_NEURON_LIMIT"],
		},
		{
			name: "C2: does not report AI_DAILY_NEURON_LIMIT when paid sign-up is on and it is registered",
			paidSignUpEnabled: "true",
			registeredNames: [...allAlways, ...allPaid, "AI_DAILY_NEURON_LIMIT"],
			expected: [],
		},
		{
			name: "C3: does not report AI_DAILY_NEURON_LIMIT when paid sign-up is unset",
			paidSignUpEnabled: undefined,
			registeredNames: [...allAlways],
			expected: [],
		},
		{
			name: "C3: does not report AI_DAILY_NEURON_LIMIT when paid sign-up is the empty string",
			paidSignUpEnabled: "",
			registeredNames: [...allAlways],
			expected: [],
		},
		{
			name: "C3: does not report AI_DAILY_NEURON_LIMIT when paid sign-up is false",
			paidSignUpEnabled: "false",
			registeredNames: [...allAlways],
			expected: [],
		},
		{
			name: "C3: does not report AI_DAILY_NEURON_LIMIT when paid sign-up is 0",
			paidSignUpEnabled: "0",
			registeredNames: [...allAlways],
			expected: [],
		},
	])("$name", ({ paidSignUpEnabled, registeredNames, expected }) => {
		const missing = missingRequiredEnvironmentNames({
			registeredNames,
			paidSignUpEnabled: paidSignUpEnabled as never,
		});
		expect(missing.filter((n) => n === "AI_DAILY_NEURON_LIMIT")).toEqual(
			expected,
		);
	});
});

import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, it, vi } from "vitest";
import { reserveAiNeurons } from "./reserveAiNeurons";

const db = {} as unknown as D1Database;
const now = "2026-12-30T01:00:00.000Z";

function makeInput(
	overrides: Partial<Parameters<typeof reserveAiNeurons>[0]> = {},
) {
	return {
		db,
		neurons: 10,
		now,
		limitSetting: "9000",
		accountId: "account-under-test",
		token: "token-under-test",
		...overrides,
	};
}

const incompleteAccountMessage = "AI account usage settings are incomplete";
const incompleteAccountDetail =
	"set both AI_ACCOUNT_USAGE_ACCOUNT_ID and AI_ACCOUNT_USAGE_TOKEN";
const invalidLimitMessage = "AI daily neuron limit setting is invalid";
const invalidLimitDetail =
	"AI_DAILY_NEURON_LIMIT must be a number from 0 to 9000";

function makeDeps(
	overrides: {
		readAccountNeuronUsage?: () => Promise<number>;
		reserveNeuronBudget?: () => Promise<boolean>;
	} = {},
) {
	return {
		readAccountNeuronUsage: vi.fn(
			overrides.readAccountNeuronUsage ?? (async () => 50),
		),
		reserveNeuronBudget: vi.fn(
			overrides.reserveNeuronBudget ?? (async () => true),
		),
		logError: vi.fn(),
	};
}

describe("reserveAiNeurons", () => {
	it.each([
		{ name: "limit is an explicit 0", limitSetting: "0" },
		{ name: "limit is 0.0", limitSetting: "0.0" },
	])(
		"returns false silently without calling anything when $name",
		async ({ limitSetting }) => {
			const deps = makeDeps();

			expect(await reserveAiNeurons(makeInput({ limitSetting }), deps)).toBe(
				false,
			);
			expect(deps.readAccountNeuronUsage).not.toHaveBeenCalled();
			expect(deps.reserveNeuronBudget).not.toHaveBeenCalled();
			expect(deps.logError).not.toHaveBeenCalled();
		},
	);

	it.each([
		{ name: "only accountId is given", overrides: { token: undefined } },
		{ name: "only token is given", overrides: { accountId: undefined } },
	])(
		"logs the incomplete account settings and returns false without reading or reserving when $name",
		async ({ overrides }) => {
			const deps = makeDeps();

			expect(await reserveAiNeurons(makeInput(overrides), deps)).toBe(false);
			expect(deps.logError).toHaveBeenCalledTimes(1);
			expect(deps.logError).toHaveBeenCalledWith(
				incompleteAccountMessage,
				incompleteAccountDetail,
			);
			const [, detail] = deps.logError.mock.calls[0] ?? [];
			expect(detail).not.toContain("token-under-test");
			expect(detail).not.toContain("account-under-test");
			expect(deps.readAccountNeuronUsage).not.toHaveBeenCalled();
			expect(deps.reserveNeuronBudget).not.toHaveBeenCalled();
		},
	);

	it.each([
		{ name: "a non-numeric word", limitSetting: "9k" },
		{ name: "a value above 9000", limitSetting: "9001" },
		{ name: "a negative value", limitSetting: "-1" },
		{ name: "a padded non-numeric value", limitSetting: " x " },
		{ name: "limit is blank", limitSetting: "" },
	])(
		"logs the invalid limit setting and returns false when the limit is $name",
		async ({ limitSetting }) => {
			const deps = makeDeps();

			expect(await reserveAiNeurons(makeInput({ limitSetting }), deps)).toBe(
				false,
			);
			expect(deps.logError).toHaveBeenCalledTimes(1);
			expect(deps.logError).toHaveBeenCalledWith(
				invalidLimitMessage,
				invalidLimitDetail,
			);
			expect(deps.readAccountNeuronUsage).not.toHaveBeenCalled();
			expect(deps.reserveNeuronBudget).not.toHaveBeenCalled();
		},
	);

	it.each([{ reserved: true }, { reserved: false }])(
		"passes the account usage to the budget reservation and returns its result when reserved is $reserved",
		async ({ reserved }) => {
			const deps = makeDeps({ reserveNeuronBudget: async () => reserved });

			expect(await reserveAiNeurons(makeInput(), deps)).toBe(reserved);
			expect(deps.readAccountNeuronUsage).toHaveBeenCalledWith(
				"account-under-test",
				"token-under-test",
				now,
			);
			expect(deps.reserveNeuronBudget).toHaveBeenCalledWith(db, 10, now, {
				limit: 9000,
				accountNeurons: 50,
			});
			expect(deps.logError).not.toHaveBeenCalled();
		},
	);

	it.each([
		{ name: "the limit setting is undefined", limitSetting: undefined },
		{ name: "the limit setting is 9000", limitSetting: "9000" },
	])(
		"counts only this app's reservations against the default limit 9000 when $name and neither AI account usage setting is given",
		async ({ limitSetting }) => {
			const deps = makeDeps();

			expect(
				await reserveAiNeurons(
					makeInput({ accountId: undefined, token: undefined, limitSetting }),
					deps,
				),
			).toBe(true);
			expect(deps.readAccountNeuronUsage).not.toHaveBeenCalled();
			expect(deps.reserveNeuronBudget).toHaveBeenCalledWith(db, 10, now, {
				limit: 9000,
				accountNeurons: undefined,
			});
			expect(deps.logError).not.toHaveBeenCalled();
		},
	);

	it("logs the account usage read error message without the token, fails closed and does not reserve", async () => {
		const deps = makeDeps({
			readAccountNeuronUsage: async () => {
				throw new Error("Account usage query failed");
			},
		});

		expect(await reserveAiNeurons(makeInput(), deps)).toBe(false);
		expect(deps.logError).toHaveBeenCalledTimes(1);
		expect(deps.logError).toHaveBeenCalledWith(
			"AI neuron budget reservation failed",
			"Account usage query failed",
		);
		const [, detail] = deps.logError.mock.calls[0] ?? [];
		expect(detail).not.toContain("token-under-test");
		expect(deps.reserveNeuronBudget).not.toHaveBeenCalled();
	});

	it.each([
		{
			name: "an Error from the budget reservation",
			reject: () => new Error("database unavailable"),
			expectedDetail: "database unavailable",
		},
		{
			name: "a non-Error rejection value",
			reject: () => "boom",
			expectedDetail: "boom",
		},
	])(
		"logs the message of $name and returns false",
		async ({ reject, expectedDetail }) => {
			const deps = makeDeps({
				reserveNeuronBudget: async () => {
					throw reject();
				},
			});

			expect(await reserveAiNeurons(makeInput(), deps)).toBe(false);
			expect(deps.logError).toHaveBeenCalledTimes(1);
			expect(deps.logError).toHaveBeenCalledWith(
				"AI neuron budget reservation failed",
				expectedDetail,
			);
		},
	);
});

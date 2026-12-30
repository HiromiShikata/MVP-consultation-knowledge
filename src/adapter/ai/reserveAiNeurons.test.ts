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
		limit: 9000,
		accountId: "account-under-test",
		token: "token-under-test",
		...overrides,
	};
}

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
		{
			name: "limit is 0",
			input: makeInput({ limit: 0 }),
		},
		{
			name: "only accountId is given",
			input: makeInput({ token: undefined }),
		},
		{
			name: "only token is given",
			input: makeInput({ accountId: undefined }),
		},
	])("returns false without calling anything when $name", async ({ input }) => {
		const deps = makeDeps();

		expect(await reserveAiNeurons(input, deps)).toBe(false);
		expect(deps.readAccountNeuronUsage).not.toHaveBeenCalled();
		expect(deps.reserveNeuronBudget).not.toHaveBeenCalled();
		expect(deps.logError).not.toHaveBeenCalled();
	});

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

	it("reserves without account usage when no account is configured", async () => {
		const deps = makeDeps();

		expect(
			await reserveAiNeurons(
				makeInput({ accountId: undefined, token: undefined }),
				deps,
			),
		).toBe(true);
		expect(deps.readAccountNeuronUsage).not.toHaveBeenCalled();
		expect(deps.reserveNeuronBudget).toHaveBeenCalledWith(db, 10, now, {
			limit: 9000,
			accountNeurons: undefined,
		});
		expect(deps.logError).not.toHaveBeenCalled();
	});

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

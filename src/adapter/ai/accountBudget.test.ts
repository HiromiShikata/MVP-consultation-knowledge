import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createNodeSqliteDatabase } from "../repository/d1/nodeSqliteDatabase";

async function budget() {
	const sqlite = new DatabaseSync(":memory:");
	for (const name of [
		"0001_foundation.sql",
		"0002_consultation.sql",
		"0009_neuron_reservations.sql",
		"0010_neuron_reservation_time.sql",
	]) {
		const path = fileURLToPath(
			new URL(`../../../migrations/${name}`, import.meta.url),
		);
		if (existsSync(path)) sqlite.exec(readFileSync(path, "utf8"));
	}
	return { sqlite, db: createNodeSqliteDatabase(sqlite) };
}

describe("configured account-wide AI budget", () => {
	it.each([
		[undefined, 9000],
		["0", 0],
		["9000", 9000],
		["123.5", 123.5],
		["-1", 0],
		["9001", 0],
		["no", 0],
		["", 0],
		["Infinity", 0],
	])("parses limit %s as %s", async (value, expected) => {
		const { parseDailyNeuronLimit } = await import("./neuronReservation");
		expect(parseDailyNeuronLimit(value)).toBe(expected);
	});
	it("accounts for recent reservations in addition to the greater daily total", async () => {
		const { reserveNeuronBudget } = await import("./neuronReservation");
		const { sqlite, db } = await budget();
		try {
			expect(
				await reserveNeuronBudget(db, 100, "2026-12-30T10:00:00.000Z", {
					limit: 1000,
					accountNeurons: 0,
				}),
			).toBe(true);
			expect(
				await reserveNeuronBudget(db, 40, "2026-12-30T10:50:00.000Z", {
					limit: 1000,
					accountNeurons: 0,
				}),
			).toBe(true);
			expect(
				await reserveNeuronBudget(db, 61, "2026-12-30T11:00:00.000Z", {
					limit: 1000,
					accountNeurons: 900,
				}),
			).toBe(false);
			expect(
				await reserveNeuronBudget(db, 60, "2026-12-30T11:00:00.000Z", {
					limit: 1000,
					accountNeurons: 900,
				}),
			).toBe(true);
		} finally {
			sqlite.close();
		}
	});
	it("blocks concurrent reservations against the same account total", async () => {
		const { reserveNeuronBudget } = await import("./neuronReservation");
		const { sqlite, db } = await budget();
		try {
			const call = () =>
				reserveNeuronBudget(db, 60, "2026-12-30T11:00:00.000Z", {
					limit: 1000,
					accountNeurons: 900,
				});
			expect(
				(await Promise.all([call(), call()])).filter(Boolean),
			).toHaveLength(1);
		} finally {
			sqlite.close();
		}
	});
	it("blocks when the configured budget is zero", async () => {
		const { reserveNeuronBudget } = await import("./neuronReservation");
		const { sqlite, db } = await budget();
		try {
			expect(
				await reserveNeuronBudget(db, 1, "2026-12-30T11:00:00.000Z", {
					limit: 0,
				}),
			).toBe(false);
		} finally {
			sqlite.close();
		}
	});
});

describe("Cloudflare account usage query", () => {
	it("rejects a full page that may omit further groups", async () => {
		const { readAccountNeuronUsage } = await import("./accountNeuronUsage");
		const data = {
			data: {
				viewer: {
					accounts: [
						{
							aiInferenceAdaptiveGroups: Array.from({ length: 10000 }, () => ({
								sum: { totalNeurons: 1 },
							})),
						},
					],
				},
			},
		};
		await expect(
			readAccountNeuronUsage(
				"account",
				"secret",
				"2026-12-30T12:00:00.000Z",
				vi
					.fn()
					.mockResolvedValue(
						new Response(JSON.stringify(data), { status: 200 }),
					),
			),
		).rejects.toThrow();
	});

	it("queries the UTC day and sums all returned groups", async () => {
		const { readAccountNeuronUsage } = await import("./accountNeuronUsage");
		const fetcher = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					data: {
						viewer: {
							accounts: [
								{
									aiInferenceAdaptiveGroups: [
										{ sum: { totalNeurons: 500 } },
										{ sum: { totalNeurons: 20.5 } },
									],
								},
							],
						},
					},
				}),
				{ status: 200 },
			),
		);
		expect(
			await readAccountNeuronUsage(
				"account-id",
				"secret-token",
				"2026-12-30T12:34:56.000Z",
				fetcher,
			),
		).toBe(520.5);
		const [url, options] = fetcher.mock.calls[0];
		expect(url).toBe("https://api.cloudflare.com/client/v4/graphql");
		expect(JSON.stringify(options)).toContain("2026-12-30T00:00:00.000Z");
		expect(JSON.stringify(options)).toContain("aiInferenceAdaptiveGroups");
		expect(JSON.stringify(options)).toContain("totalNeurons");
	});
	it("accepts the response shape of a read-only query with the errors field null", async () => {
		const { readAccountNeuronUsage } = await import("./accountNeuronUsage");
		const fetcher = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					data: {
						viewer: {
							accounts: [
								{
									aiInferenceAdaptiveGroups: [
										{ sum: { totalNeurons: 1234.5 } },
									],
								},
							],
						},
					},
					errors: null,
				}),
				{ status: 200 },
			),
		);
		expect(
			await readAccountNeuronUsage(
				"example-account-id",
				"example-token",
				"2026-12-31T06:00:00.000Z",
				fetcher,
			),
		).toBe(1234.5);
	});
	it.each([
		new Response("error", { status: 500 }),
		new Response(JSON.stringify({ errors: [{ message: "denied" }] }), {
			status: 200,
		}),
		new Response(JSON.stringify({ data: { viewer: { accounts: [] } } }), {
			status: 200,
		}),
		new Response(
			JSON.stringify({
				data: {
					viewer: {
						accounts: [
							{ aiInferenceAdaptiveGroups: [{ sum: { totalNeurons: -1 } }] },
						],
					},
				},
			}),
			{ status: 200 },
		),
	])("rejects unsuccessful and malformed responses", async (response) => {
		const { readAccountNeuronUsage } = await import("./accountNeuronUsage");
		await expect(
			readAccountNeuronUsage(
				"account-id",
				"secret-token",
				"2026-12-30T12:00:00.000Z",
				vi.fn().mockResolvedValue(response),
			),
		).rejects.toThrow();
	});
});

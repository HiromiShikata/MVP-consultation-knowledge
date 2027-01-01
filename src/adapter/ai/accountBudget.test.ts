import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createNodeSqliteDatabase } from "../repository/d1/nodeSqliteDatabase";

async function budget() {
	const sqlite = new DatabaseSync(":memory:");
	for (const name of [
		"0001_foundation.sql",
		"0002_consultation.sql",
		"0009_neuron_reservations.sql",
	]) {
		const path = fileURLToPath(
			new URL(`../../../migrations/${name}`, import.meta.url),
		);
		if (existsSync(path)) sqlite.exec(readFileSync(path, "utf8"));
	}
	return { sqlite, db: createNodeSqliteDatabase(sqlite) };
}

describe("configured daily AI budget", () => {
	it.each([
		[undefined, 0],
		["  ", 0],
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
	it("refuses a reservation that would exceed the configured limit", async () => {
		const { reserveNeuronBudget } = await import("./neuronReservation");
		const { sqlite, db } = await budget();
		try {
			const now = "2026-12-30T10:00:00.000Z";
			expect(await reserveNeuronBudget(db, 600, now, 1000)).toBe(true);
			expect(await reserveNeuronBudget(db, 401, now, 1000)).toBe(false);
			expect(await reserveNeuronBudget(db, 400, now, 1000)).toBe(true);
		} finally {
			sqlite.close();
		}
	});
	it("allows only one of two concurrent reservations that together exceed the limit", async () => {
		const { reserveNeuronBudget } = await import("./neuronReservation");
		const { sqlite, db } = await budget();
		try {
			const now = "2026-12-30T10:00:00.000Z";
			const results = await Promise.all([
				reserveNeuronBudget(db, 600, now, 1000),
				reserveNeuronBudget(db, 600, now, 1000),
			]);
			expect(results.filter(Boolean)).toHaveLength(1);
		} finally {
			sqlite.close();
		}
	});
	it("blocks every reservation when the configured limit is zero", async () => {
		const { reserveNeuronBudget } = await import("./neuronReservation");
		const { sqlite, db } = await budget();
		try {
			expect(
				await reserveNeuronBudget(db, 0.1, "2026-12-30T10:00:00.000Z", 0),
			).toBe(false);
		} finally {
			sqlite.close();
		}
	});
});

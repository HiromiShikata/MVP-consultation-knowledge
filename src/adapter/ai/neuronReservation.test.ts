import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createNodeSqliteDatabase } from "../repository/d1/nodeSqliteDatabase";

const today = "2026-12-30T23:59:59.000Z";
const tomorrow = "2026-12-31T00:00:00.000Z";

async function openBudget() {
	const { reserveNeuronBudget } = await import("./neuronReservation");
	const sqlite = new DatabaseSync(":memory:");
	for (const name of [
		"0001_foundation.sql",
		"0002_consultation.sql",
		"0009_neuron_reservations.sql",
	]) {
		sqlite.exec(
			readFileSync(
				fileURLToPath(new URL(`../../../migrations/${name}`, import.meta.url)),
				"utf8",
			),
		);
	}
	const database = createNodeSqliteDatabase(sqlite);
	return {
		sqlite,
		reserve: (neurons: number, now = today) =>
			reserveNeuronBudget(database, neurons, now),
	};
}

describe("atomic daily Neurons reservations", () => {
	it("does not call AI if the next reservation exceeds the remaining 0.1", async () => {
		const { sqlite, reserve } = await openBudget();
		try {
			expect(await reserve(8999.9)).toBe(true);
			const callAi = vi.fn();
			if (await reserve(0.2)) await callAi();
			expect(callAi).not.toHaveBeenCalled();
		} finally {
			sqlite.close();
		}
	});
	it("allows only one of two concurrent calls when their combined estimates exceed the budget", async () => {
		const { sqlite, reserve } = await openBudget();
		try {
			expect(await reserve(8990)).toBe(true);
			const callAi = vi.fn();
			const attempt = async () => {
				if (await reserve(6)) callAi();
			};
			await Promise.all([attempt(), attempt()]);
			expect(callAi).toHaveBeenCalledTimes(1);
			expect(await reserve(5)).toBe(false);
		} finally {
			sqlite.close();
		}
	});
	it("retains the reservation after a failed AI call", async () => {
		const { sqlite, reserve } = await openBudget();
		try {
			const callAi = vi.fn().mockRejectedValue(new Error("unavailable"));
			const invoke = async () => {
				if (await reserve(9000)) await callAi();
			};
			await expect(invoke()).rejects.toThrow("unavailable");
			expect(callAi).toHaveBeenCalledTimes(1);
			expect(await reserve(0.1)).toBe(false);
		} finally {
			sqlite.close();
		}
	});
	it("caps the reservations at the daily limit it is given", async () => {
		const { reserveNeuronBudget } = await import("./neuronReservation");
		const sqlite = new DatabaseSync(":memory:");
		for (const name of [
			"0001_foundation.sql",
			"0002_consultation.sql",
			"0009_neuron_reservations.sql",
		]) {
			sqlite.exec(
				readFileSync(
					fileURLToPath(
						new URL(`../../../migrations/${name}`, import.meta.url),
					),
					"utf8",
				),
			);
		}
		const database = createNodeSqliteDatabase(sqlite);
		try {
			expect(await reserveNeuronBudget(database, 100, today, 100)).toBe(true);
			expect(await reserveNeuronBudget(database, 1, today, 100)).toBe(false);
			expect(await reserveNeuronBudget(database, 1, tomorrow, 100)).toBe(true);
		} finally {
			sqlite.close();
		}
	});

	it("starts a new budget at 00:00 UTC", async () => {
		const { sqlite, reserve } = await openBudget();
		try {
			expect(await reserve(9000)).toBe(true);
			expect(await reserve(1)).toBe(false);
			expect(await reserve(9000, tomorrow)).toBe(true);
			expect(await reserve(1, tomorrow)).toBe(false);
		} finally {
			sqlite.close();
		}
	});
});

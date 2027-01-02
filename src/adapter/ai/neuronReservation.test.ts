import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createNodeSqliteDatabase } from "../repository/d1/nodeSqliteDatabase";
import {
	parseDailyNeuronLimit,
	reserveNeuronBudget,
} from "./neuronReservation";

const today = "2026-12-30T23:59:59.000Z";
const tomorrow = "2026-12-31T00:00:00.000Z";

async function openBudget() {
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
		database,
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

describe("daily neuron limit", () => {
	it.each([
		[undefined, 0],
		["", 0],
		["  \t", 0],
		["not-a-number", 0],
		["-1", 0],
		["9001", 0],
		["0", 0],
		["9000", 9000],
		["123.5", 123.5],
	])("parses %s as %s", (value, expected) => {
		expect(parseDailyNeuronLimit(value)).toBe(expected);
	});

	it.each([
		[0, false],
		[9000, true],
		[9001, false],
	])("reserves with limit %s as %s", async (limit, expected) => {
		const { sqlite, database } = await openBudget();
		try {
			expect(
				await reserveNeuronBudget(
					database,
					1,
					"2026-12-30T10:00:00.000Z",
					limit,
				),
			).toBe(expected);
		} finally {
			sqlite.close();
		}
	});
});

import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, it, vi } from "vitest";
import { reserveAiNeurons } from "./reserveAiNeurons";

const db = {} as D1Database;
const now = "2026-12-30T10:00:00.000Z";

function deps(reserved = true) {
	return {
		reserveNeuronBudget: vi.fn().mockResolvedValue(reserved),
		logError: vi.fn(),
	};
}

describe("reserveAiNeurons", () => {
	it.each([
		["0.5", 0.5],
		["9000", 9000],
	])(
		"reserves against the daily limit %s as %s",
		async (limitSetting, limit) => {
			const d = deps();
			const result = await reserveAiNeurons(
				{ db, neurons: 10, now, limitSetting },
				d,
			);
			expect(result).toBe("reserved");
			expect(d.reserveNeuronBudget).toHaveBeenCalledWith(db, 10, now, limit);
			expect(d.logError).not.toHaveBeenCalled();
		},
	);
	it.each([undefined, "", "  "])(
		"reports AI unavailable and logs a missing setting when the limit setting is %j",
		async (limitSetting) => {
			const d = deps();
			expect(
				await reserveAiNeurons({ db, neurons: 10, now, limitSetting }, d),
			).toBe("unavailable");
			expect(d.reserveNeuronBudget).not.toHaveBeenCalled();
			expect(d.logError).toHaveBeenCalledTimes(1);
			expect(d.logError).toHaveBeenCalledWith(
				"AI daily neuron limit setting is missing",
				expect.any(String),
			);
		},
	);
	it("reports AI unavailable without a log when the limit is 0", async () => {
		const d = deps();
		expect(
			await reserveAiNeurons({ db, neurons: 10, now, limitSetting: "0" }, d),
		).toBe("unavailable");
		expect(d.reserveNeuronBudget).not.toHaveBeenCalled();
		expect(d.logError).not.toHaveBeenCalled();
	});
	it("reports the limit reached when the reservation is over the limit", async () => {
		const d = deps(false);
		expect(
			await reserveAiNeurons({ db, neurons: 10, now, limitSetting: "9000" }, d),
		).toBe("limitReached");
		expect(d.reserveNeuronBudget).toHaveBeenCalledTimes(1);
	});
	it("reports AI unavailable without reserving when the limit is 0", async () => {
		const d = deps();
		expect(
			await reserveAiNeurons({ db, neurons: 10, now, limitSetting: "0" }, d),
		).toBe("unavailable");
		expect(d.reserveNeuronBudget).not.toHaveBeenCalled();
		expect(d.logError).not.toHaveBeenCalled();
	});
	it.each(["no", "-1", "9001", "Infinity"])(
		"stops AI and logs when the limit setting %j is invalid",
		async (limitSetting) => {
			const d = deps();
			expect(
				await reserveAiNeurons({ db, neurons: 10, now, limitSetting }, d),
			).toBe("unavailable");
			expect(d.reserveNeuronBudget).not.toHaveBeenCalled();
			expect(d.logError).toHaveBeenCalledWith(
				"AI daily neuron limit setting is invalid",
				"AI_DAILY_NEURON_LIMIT must be a number from 0 to 9000",
			);
		},
	);
	it("logs a reservation failure without the error reaching the caller", async () => {
		const d = deps();
		d.reserveNeuronBudget.mockRejectedValue(new Error("database unavailable"));
		expect(
			await reserveAiNeurons({ db, neurons: 10, now, limitSetting: "9000" }, d),
		).toBe("unavailable");
		expect(d.logError).toHaveBeenCalledWith(
			"AI neuron budget reservation failed",
			"database unavailable",
		);
	});
});

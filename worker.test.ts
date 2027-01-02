import type { Fetcher, R2Bucket } from "@cloudflare/workers-types";
import { describe, expect, it } from "vitest";
import { createDeps } from "./worker";
import { FakeD1Database } from "./src/adapter/repository/d1/fakeD1";

const validWav = () => {
	const bytes = new Uint8Array(46);
	const view = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("RIFF"), 0);
	view.setUint32(4, 38, true);
	bytes.set(new TextEncoder().encode("WAVEfmt "), 8);
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, 16000, true);
	view.setUint32(28, 32000, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	bytes.set(new TextEncoder().encode("data"), 36);
	view.setUint32(40, 2, true);
	return bytes;
};

describe("createDeps", () => {
	it.each([
		{
			name: "unset",
			limitSetting: undefined,
			reservationLimit: undefined,
			reason: "unavailable",
		},
		{
			name: "empty",
			limitSetting: "",
			reservationLimit: undefined,
			reason: "unavailable",
		},
		{
			name: "invalid",
			limitSetting: "not-a-number",
			reservationLimit: undefined,
			reason: "unavailable",
		},
		{ name: "9000", limitSetting: "9000", reservationLimit: 9000, reason: "dailyLimit" },
	])(
		"wires the AI daily neuron limit for $name settings",
		async ({ limitSetting, reservationLimit, reason }) => {
			const db = new FakeD1Database();
			const deps = createDeps({
				DB: db,
				ASSETS: {} as Fetcher,
				OBJECTS: {} as R2Bucket,
				AI_MODE: "workersAi",
				AI_DAILY_NEURON_LIMIT: limitSetting,
				AI: { run: async () => ({}) },
			});

			expect(deps.ai.mode).toBe("workersAi");
			expect(
				await deps.ai.transcribe({
					window: { sequence: 0, startMs: 0, wav: validWav() },
					language: "ja",
					consultationTitle: "相談",
					referenceDocumentNames: [],
					subject: { kind: "consultation", id: "consultation-1" },
				}),
			).toEqual({ status: "failed", reason });

			if (reservationLimit === undefined) {
				expect(db.calls).toHaveLength(0);
			} else {
				expect(db.calls).toHaveLength(1);
				expect(db.calls[0]?.args).toContain(reservationLimit);
			}
		},
	);
});

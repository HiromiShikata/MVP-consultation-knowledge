import { describe, expect, it } from "vitest";
import { ConsultationPurge } from "./consultationPurge";

const NOW = "2026-12-28T12:00:00.000Z";

function fakes(options: {
	keysByTenant?: Record<
		string,
		{ consultationId: string; objectKeys: string[] }[]
	>;
	deleteFails?: string[];
}) {
	const purged: { tenantId: string; ids: string[] }[] = [];
	const updates: unknown[] = [];
	const statusUpdates: unknown[] = [];
	const deletedKeys: string[] = [];
	const repositories = {
		recordings: {
			listStaleRecording: async (cutoff: string) => {
				expect(cutoff).toBe("2026-12-28T11:50:00.000Z");
				return [
					{
						tenantId: "t1",
						consultationId: "c-stale",
						recording: {
							id: "r-stale",
							consultationId: "c-stale",
							source: "live",
							status: "recording",
							microphone: "builtin",
							captureSource: "fullScreen",
							startedAt: "x",
							lastReceivedAt: "x",
							endedAt: null,
							durationMs: null,
						},
					},
				];
			},
			update: async (row: unknown) => {
				updates.push(row);
			},
		},
		consultations: {
			updateStatus: async (tenantId: string, id: string, patch: unknown) => {
				statusUpdates.push({ tenantId, id, patch });
			},
			listExpiredObjectKeys: async (tenantId: string) =>
				options.keysByTenant?.[tenantId] ?? [],
			purgeByIds: async (tenantId: string, ids: string[]) => {
				purged.push({ tenantId, ids });
			},
		},
	} as never;
	const objects = {
		delete: async (key: string) => {
			if (options.deleteFails?.includes(key)) throw new Error(`denied ${key}`);
			deletedKeys.push(key);
		},
	};
	return { repositories, objects, purged, updates, statusUpdates, deletedKeys };
}

describe("ConsultationPurge", () => {
	it("marks a stale recording as timed out and purges expired consultations with their objects", async () => {
		const f = fakes({
			keysByTenant: {
				t1: [{ consultationId: "c1", objectKeys: ["a.wav", "s.jpg"] }],
			},
		});
		const result = await ConsultationPurge(f.repositories, {
			tenantIds: ["t1"],
			nowIso: NOW,
			objects: f.objects,
		});
		expect(result).toEqual({
			timedOutConsultationIds: ["c-stale"],
			purgedConsultationIds: ["c1"],
			failures: [],
		});
		expect(f.statusUpdates).toEqual([
			{
				tenantId: "t1",
				id: "c-stale",
				patch: { status: "failed", failureCode: "recordingTimedOut" },
			},
		]);
		expect(f.updates).toMatchObject([{ id: "r-stale", status: "failed" }]);
		expect(f.deletedKeys).toEqual(["a.wav", "s.jpg"]);
		expect(f.purged).toEqual([{ tenantId: "t1", ids: ["c1"] }]);
	});

	it("keeps a consultation whose object deletion failed and reports the failure", async () => {
		const f = fakes({
			keysByTenant: {
				t1: [
					{ consultationId: "c1", objectKeys: ["a.wav"] },
					{ consultationId: "c2", objectKeys: ["b.wav"] },
				],
			},
			deleteFails: ["a.wav"],
		});
		const result = await ConsultationPurge(f.repositories, {
			tenantIds: ["t1"],
			nowIso: NOW,
			objects: f.objects,
		});
		expect(result.purgedConsultationIds).toEqual(["c2"]);
		expect(result.failures).toEqual([
			{ consultationId: "c1", message: "a.wav: denied a.wav" },
		]);
		expect(f.purged).toEqual([{ tenantId: "t1", ids: ["c2"] }]);
	});

	it("does nothing for a tenant without expired consultations", async () => {
		const f = fakes({});
		const result = await ConsultationPurge(f.repositories, {
			tenantIds: ["t9"],
			nowIso: NOW,
			objects: f.objects,
		});
		expect(result.purgedConsultationIds).toEqual([]);
		expect(f.purged).toHaveLength(0);
	});
});

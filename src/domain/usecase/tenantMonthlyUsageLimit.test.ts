import { describe, expect, it } from "vitest";
import type {
	TenantMonthlyUsage,
	TenantMonthlyUsageIncrement,
	UtcMonth,
} from "../entity/TenantMonthlyUsage";
import type {
	TenantMonthlyUsageAddResult,
	TenantMonthlyUsageRepository,
} from "./adapter-interface/repository/TenantMonthlyUsageRepository";
import {
	addTenantQuestionCount,
	addTenantRecordingSeconds,
	addTenantRecordingSecondsOnce,
	checkTenantAudioChunkAdmission,
	checkTenantRecordingAdmission,
	nextUtcMonthResetIso,
	refundTenantQuestionCount,
	type TenantMonthlyUsageGate,
} from "./tenantMonthlyUsageLimit";

const LIMIT = { recordingSeconds: 600, questionCount: 3 };
const NOW = "2027-01-15T12:00:00.000Z";
const RESET = "2027-02-01T00:00:00.000Z";

class InMemoryUsages implements TenantMonthlyUsageRepository {
	readonly rows = new Map<string, TenantMonthlyUsage>();
	readonly countedRecordingIds = new Set<string>();
	async subtractWithFloor(subtraction: {
		tenantId: string;
		utcMonth: UtcMonth;
		recordingSecondsDelta: number;
		questionCountDelta: number;
	}) {
		const key = this.key(subtraction.tenantId, subtraction.utcMonth);
		const current = this.rows.get(key);
		if (!current) return;
		this.rows.set(key, {
			...current,
			recordingSeconds: Math.max(
				0,
				current.recordingSeconds - subtraction.recordingSecondsDelta,
			),
			questionCount: Math.max(
				0,
				current.questionCount - subtraction.questionCountDelta,
			),
		});
	}
	async addRecordingSecondsOnce(increment: {
		tenantId: string;
		utcMonth: UtcMonth;
		recordingId: string;
		recordingSeconds: number;
		countedAtIso: string;
	}) {
		if (this.countedRecordingIds.has(increment.recordingId)) return;
		this.countedRecordingIds.add(increment.recordingId);
		const key = this.key(increment.tenantId, increment.utcMonth);
		const current = this.rows.get(key) ?? {
			tenantId: increment.tenantId,
			utcMonth: increment.utcMonth,
			recordingSeconds: 0,
			questionCount: 0,
		};
		this.rows.set(key, {
			...current,
			recordingSeconds: current.recordingSeconds + increment.recordingSeconds,
		});
	}
	private key(tenantId: string, utcMonth: UtcMonth) {
		return `${tenantId}|${utcMonth}`;
	}
	async findByTenantAndMonth(tenantId: string, utcMonth: UtcMonth) {
		return this.rows.get(this.key(tenantId, utcMonth)) ?? null;
	}
	async addWithinLimit(
		increment: TenantMonthlyUsageIncrement,
	): Promise<TenantMonthlyUsageAddResult> {
		const key = this.key(increment.tenantId, increment.utcMonth);
		const current = this.rows.get(key) ?? {
			tenantId: increment.tenantId,
			utcMonth: increment.utcMonth,
			recordingSeconds: 0,
			questionCount: 0,
		};
		const next = {
			...current,
			recordingSeconds:
				current.recordingSeconds + increment.recordingSecondsDelta,
			questionCount: current.questionCount + increment.questionCountDelta,
		};
		if (
			next.recordingSeconds > increment.limit.recordingSeconds ||
			next.questionCount > increment.limit.questionCount
		)
			return { outcome: "limitExceeded" };
		this.rows.set(key, next);
		return { outcome: "added", usage: next };
	}
}

const gateWith = (
	usages: InMemoryUsages,
	overrides: Partial<
		Pick<TenantMonthlyUsageGate, "hasContract" | "limit">
	> = {},
): TenantMonthlyUsageGate => ({
	monthlyUsages: usages,
	hasContract: async () => true,
	limit: LIMIT,
	...overrides,
});

const seeded = (recordingSeconds: number, questionCount: number) => {
	const usages = new InMemoryUsages();
	usages.rows.set(`t1|2027-01`, {
		tenantId: "t1",
		utcMonth: "2027-01" as UtcMonth,
		recordingSeconds,
		questionCount,
	});
	return usages;
};

describe("nextUtcMonthResetIso", () => {
	it.each([
		{ now: "2027-01-15T12:00:00.000Z", expected: "2027-02-01T00:00:00.000Z" },
		{ now: "2026-12-31T23:59:59.999Z", expected: "2027-01-01T00:00:00.000Z" },
	])("$now resets at $expected", ({ now, expected }) => {
		expect(nextUtcMonthResetIso(now)).toBe(expected);
	});
});

describe("checkTenantRecordingAdmission", () => {
	it.each([
		{
			name: "flag off (no limit)",
			seeded: [600, 0],
			gate: { limit: null },
			expected: { counted: false },
		},
		{
			name: "no contract row",
			seeded: [600, 0],
			gate: { hasContract: async () => false },
			expected: { counted: false },
		},
		{
			name: "under limit",
			seeded: [599, 0],
			gate: {},
			expected: { counted: true, status: "allowed" },
		},
		{
			name: "at limit",
			seeded: [600, 0],
			gate: {},
			expected: {
				counted: true,
				status: "limitReached",
				limitKind: "recordingSeconds",
				resetAtIso: RESET,
			},
		},
	])("$name", async ({ seeded: [s, q], gate, expected }) => {
		const result = await checkTenantRecordingAdmission(
			gateWith(seeded(s, q), gate),
			{ tenantId: "t1", nowIso: NOW },
		);
		expect(result).toEqual(expected);
	});
});

describe("checkTenantAudioChunkAdmission", () => {
	it.each([
		{
			name: "at limit, new recording has no audio",
			hasAudio: false,
			expected: {
				counted: true,
				status: "limitReached",
				limitKind: "recordingSeconds",
				resetAtIso: RESET,
			},
		},
		{
			name: "at limit, recording already has audio keeps saving",
			hasAudio: true,
			expected: { counted: false },
		},
	])("$name", async ({ hasAudio, expected }) => {
		const result = await checkTenantAudioChunkAdmission(
			gateWith(seeded(600, 0)),
			{
				tenantId: "t1",
				nowIso: NOW,
				recordingHasAudio: hasAudio,
			},
		);
		expect(result).toEqual(expected);
	});
});

describe("addTenantRecordingSeconds", () => {
	it.each([
		{
			name: "counts the server-derived length",
			limit: LIMIT,
			seconds: 90,
			expectedSeconds: 90,
		},
		{
			name: "keeps a recording that crosses the limit",
			limit: LIMIT,
			seconds: 700,
			expectedSeconds: 700,
		},
		{
			name: "flag off counts nothing",
			limit: null,
			seconds: 90,
			expectedSeconds: 0,
		},
	])("$name", async ({ limit, seconds, expectedSeconds }) => {
		const usages = new InMemoryUsages();
		const result = await addTenantRecordingSeconds(
			gateWith(usages, { limit }),
			{
				tenantId: "t1",
				nowIso: NOW,
				recordingSeconds: seconds,
			},
		);
		expect(result.counted).toBe(limit !== null);
		expect(usages.rows.get("t1|2027-01")?.recordingSeconds ?? 0).toBe(
			expectedSeconds,
		);
	});
});

describe("addTenantQuestionCount", () => {
	it.each([
		{
			name: "adds one under limit",
			seeded: [0, 2],
			expected: { counted: true, status: "added" },
			finalCount: 3,
		},
		{
			name: "refuses at limit",
			seeded: [0, 3],
			expected: {
				counted: true,
				status: "limitReached",
				limitKind: "questionCount",
				resetAtIso: RESET,
			},
			finalCount: 3,
		},
		{
			name: "ignores a recording over its limit",
			seeded: [900, 1],
			expected: { counted: true, status: "added" },
			finalCount: 2,
		},
	])("$name", async ({ seeded: [s, q], expected, finalCount }) => {
		const usages = seeded(s, q);
		const result = await addTenantQuestionCount(gateWith(usages), {
			tenantId: "t1",
			nowIso: NOW,
		});
		expect(result).toEqual(expected);
		expect(usages.rows.get("t1|2027-01")?.questionCount).toBe(finalCount);
	});

	it("never exceeds the limit under simultaneous requests", async () => {
		const usages = seeded(0, 0);
		const gate = gateWith(usages);
		const results = await Promise.all(
			Array.from({ length: 10 }, () =>
				addTenantQuestionCount(gate, { tenantId: "t1", nowIso: NOW }),
			),
		);
		expect(
			results.filter((r) => r.counted && r.status === "added"),
		).toHaveLength(LIMIT.questionCount);
		expect(usages.rows.get("t1|2027-01")?.questionCount).toBe(
			LIMIT.questionCount,
		);
	});
});

describe("addTenantRecordingSecondsOnce", () => {
	it("counts a recording once even when it is completed again", async () => {
		const usages = new InMemoryUsages();
		const gate = gateWith(usages);
		await addTenantRecordingSecondsOnce(gate, {
			tenantId: "tenant-1",
			nowIso: NOW,
			recordingId: "recording-1",
			recordingSeconds: 120,
		});
		await addTenantRecordingSecondsOnce(gate, {
			tenantId: "tenant-1",
			nowIso: NOW,
			recordingId: "recording-1",
			recordingSeconds: 120,
		});
		expect(usages.rows.get("tenant-1|2027-01")?.recordingSeconds).toBe(120);
	});

	it("does not count when the limit is null or the tenant has no contract", async () => {
		const usages = new InMemoryUsages();
		await addTenantRecordingSecondsOnce(gateWith(usages, { limit: null }), {
			tenantId: "tenant-1",
			nowIso: NOW,
			recordingId: "recording-1",
			recordingSeconds: 120,
		});
		await addTenantRecordingSecondsOnce(
			gateWith(usages, { hasContract: async () => false }),
			{
				tenantId: "tenant-1",
				nowIso: NOW,
				recordingId: "recording-2",
				recordingSeconds: 120,
			},
		);
		expect(usages.rows.size).toBe(0);
	});
});

describe("refundTenantQuestionCount", () => {
	it("gives back one question and never goes below zero", async () => {
		const usages = new InMemoryUsages();
		const gate = gateWith(usages);
		await addTenantQuestionCount(gate, { tenantId: "tenant-1", nowIso: NOW });
		await refundTenantQuestionCount(gate, {
			tenantId: "tenant-1",
			nowIso: NOW,
		});
		await refundTenantQuestionCount(gate, {
			tenantId: "tenant-1",
			nowIso: NOW,
		});
		expect(usages.rows.get("tenant-1|2027-01")?.questionCount).toBe(0);
	});
});

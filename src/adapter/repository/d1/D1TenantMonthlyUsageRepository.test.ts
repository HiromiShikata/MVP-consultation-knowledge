import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, test } from "vitest";
import type {
	TenantMonthlyUsageLimit,
	UtcMonth,
} from "../../../domain/entity/TenantMonthlyUsage";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import { D1TenantMonthlyUsageRepository } from "./D1TenantMonthlyUsageRepository";

const MIGRATIONS_DIRECTORY = fileURLToPath(
	new URL("../../../../migrations/", import.meta.url),
);
const MONTH = "2026-01" as UtcMonth;
const LIMIT: TenantMonthlyUsageLimit = {
	recordingSeconds: 100,
	questionCount: 5,
};

const createRepository = () => {
	const database = new DatabaseSync(":memory:");
	for (const name of readdirSync(MIGRATIONS_DIRECTORY)
		.filter((file) => file.endsWith(".sql"))
		.sort()) {
		database.exec(readFileSync(`${MIGRATIONS_DIRECTORY}${name}`, "utf8"));
	}
	return {
		database,
		repository: new D1TenantMonthlyUsageRepository(
			createNodeSqliteDatabase(database),
		),
	};
};

describe("D1TenantMonthlyUsageRepository", () => {
	let state: ReturnType<typeof createRepository>;

	beforeEach(() => {
		state = createRepository();
	});

	test("findByTenantAndMonth returns null until a usage is added", async () => {
		expect(
			await state.repository.findByTenantAndMonth("tenant", MONTH),
		).toBeNull();
	});

	test.each([
		{
			name: "a first increment within the limit is added",
			seed: [],
			increment: { recordingSecondsDelta: 40, questionCountDelta: 2 },
			outcome: "added",
			expectedUsage: { recordingSeconds: 40, questionCount: 2 },
		},
		{
			name: "an increment that lands exactly on the limit is added",
			seed: [{ recordingSeconds: 60, questionCount: 3 }],
			increment: { recordingSecondsDelta: 40, questionCountDelta: 2 },
			outcome: "added",
			expectedUsage: { recordingSeconds: 100, questionCount: 5 },
		},
		{
			name: "an increment over the recording limit is refused and leaves the row unchanged",
			seed: [{ recordingSeconds: 60, questionCount: 3 }],
			increment: { recordingSecondsDelta: 41, questionCountDelta: 0 },
			outcome: "limitExceeded",
			expectedUsage: { recordingSeconds: 60, questionCount: 3 },
		},
		{
			name: "an increment over the question limit is refused and leaves the row unchanged",
			seed: [{ recordingSeconds: 60, questionCount: 3 }],
			increment: { recordingSecondsDelta: 1, questionCountDelta: 3 },
			outcome: "limitExceeded",
			expectedUsage: { recordingSeconds: 60, questionCount: 3 },
		},
		{
			name: "a first increment over the limit is refused and no row is created",
			seed: [],
			increment: { recordingSecondsDelta: 101, questionCountDelta: 0 },
			outcome: "limitExceeded",
			expectedUsage: null,
		},
		{
			name: "a negative delta is refused and leaves the row unchanged",
			seed: [{ recordingSeconds: 60, questionCount: 3 }],
			increment: { recordingSecondsDelta: -1, questionCountDelta: 0 },
			outcome: "limitExceeded",
			expectedUsage: { recordingSeconds: 60, questionCount: 3 },
		},
	])("$name", async ({ seed, increment, outcome, expectedUsage }) => {
		for (const row of seed) {
			state.database
				.prepare(
					"INSERT INTO tenant_monthly_usages (tenant_id, utc_month, recording_seconds, question_count) VALUES ('tenant', ?, ?, ?)",
				)
				.run(MONTH, row.recordingSeconds, row.questionCount);
		}
		const result = await state.repository.addWithinLimit({
			tenantId: "tenant",
			utcMonth: MONTH,
			...increment,
			limit: LIMIT,
		});
		expect(result.outcome).toBe(outcome);
		const stored = await state.repository.findByTenantAndMonth("tenant", MONTH);
		expect(
			stored === null
				? null
				: {
						recordingSeconds: stored.recordingSeconds,
						questionCount: stored.questionCount,
					},
		).toEqual(expectedUsage);
	});

	test("an added increment returns the accumulated usage for the tenant and month", async () => {
		await state.repository.addWithinLimit({
			tenantId: "tenant",
			utcMonth: MONTH,
			recordingSecondsDelta: 30,
			questionCountDelta: 1,
			limit: LIMIT,
		});
		const result = await state.repository.addWithinLimit({
			tenantId: "tenant",
			utcMonth: MONTH,
			recordingSecondsDelta: 30,
			questionCountDelta: 1,
			limit: LIMIT,
		});
		expect(result).toEqual({
			outcome: "added",
			usage: {
				tenantId: "tenant",
				utcMonth: MONTH,
				recordingSeconds: 60,
				questionCount: 2,
			},
		});
	});

	test("usage is scoped by tenant and by UTC month", async () => {
		await state.repository.addWithinLimit({
			tenantId: "tenant",
			utcMonth: MONTH,
			recordingSecondsDelta: 90,
			questionCountDelta: 0,
			limit: LIMIT,
		});
		const nextMonth = "2026-02" as UtcMonth;
		expect(
			(
				await state.repository.addWithinLimit({
					tenantId: "tenant",
					utcMonth: nextMonth,
					recordingSecondsDelta: 90,
					questionCountDelta: 0,
					limit: LIMIT,
				})
			).outcome,
		).toBe("added");
		expect(
			(
				await state.repository.addWithinLimit({
					tenantId: "other",
					utcMonth: MONTH,
					recordingSecondsDelta: 90,
					questionCountDelta: 0,
					limit: LIMIT,
				})
			).outcome,
		).toBe("added");
	});
});

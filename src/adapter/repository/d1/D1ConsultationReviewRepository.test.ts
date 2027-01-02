import { describe, expect, it } from "vitest";
import type { ConsultationPassage } from "../../../domain/consultation/types";
import type { D1RepositoryStatement } from "./D1RepositoryDatabase";
import {
	D1AiUsageRepository,
	D1ConsultationPassageRepository,
	D1ConsultationPassageMaskRepository,
	type D1BatchDatabase,
} from "./D1ConsultationReviewRepository";

type Call = { sql: string; args: unknown[] };

const createDatabase = (
	rows: Record<string, unknown>[] = [],
	totals: Record<string, unknown> | null = null,
) => {
	const calls: Call[] = [];
	const batches: Call[][] = [];
	const statement = (
		sql: string,
		args: unknown[] = [],
	): D1RepositoryStatement => ({
		bind: (...values: unknown[]) => statement(sql, values),
		all: async <T>() => {
			calls.push({ sql, args });
			return { results: rows as T[] };
		},
		first: async <T>() => {
			calls.push({ sql, args });
			return (
				sql.includes("COUNT(*)") || sql.includes("MAX(sequence)")
					? totals
					: (rows[0] ?? null)
			) as T | null;
		},
		run: async () => {
			calls.push({ sql, args });
			return { success: true };
		},
	});
	const database: D1BatchDatabase = {
		prepare: (sql: string) => statement(sql),
		batch: async (statements: D1RepositoryStatement[]) => {
			const executed: Call[] = [];
			for (const item of statements) {
				await item.run();
			}
			executed.push(...calls.splice(0));
			batches.push(executed);
			return [];
		},
	};
	return { database, calls, batches };
};

const passageRow = (overrides: Record<string, unknown>) => ({
	id: "p1",
	consultation_id: "c1",
	recording_id: "r1",
	sequence: 1,
	start_ms: 0,
	end_ms: 1000,
	text: "本文",
	masked_text: "本文",
	speaker_kind: null,
	speaker_participant_id: null,
	speaker_user_id: null,
	expert_note: null,
	...overrides,
});

describe("D1ConsultationPassageRepository", () => {
	it("finds a passage by consultation and passage ID", async () => {
		const { database, calls } = createDatabase([
			{
				id: "p1",
				consultation_id: "c1",
				recording_id: "r1",
				sequence: 1,
				start_ms: 10,
				end_ms: 20,
				text: "本文",
				masked_text: "本文",
				speaker_kind: "staff",
				speaker_participant_id: null,
				speaker_user_id: "u1",
				expert_note: null,
			},
		]);
		const result = await new D1ConsultationPassageRepository(database).findById(
			"c1",
			"p1",
		);
		expect(result?.speaker).toEqual({ kind: "staff", userId: "u1" });
		expect(calls[0]?.args).toEqual(["c1", "p1"]);
	});

	it("reads the addressee from both passage lookup and list", async () => {
		const { database, calls } = createDatabase(
			[passageRow({ addressee_user_id: "u2" })],
			{ total: 1 },
		);
		const repository = new D1ConsultationPassageRepository(database);
		expect(await repository.findById("c1", "p1")).toMatchObject({
			addresseeUserId: "u2",
		});
		expect(
			(await repository.listByConsultation("c1", 10, 0)).items[0],
		).toMatchObject({ addresseeUserId: "u2" });
		expect(calls[0]?.sql).toContain("addressee_user_id");
		expect(calls[2]?.sql).toContain("addressee_user_id");
	});

	it("assigns and clears a passage addressee", async () => {
		const { database, calls } = createDatabase();
		const repository = new D1ConsultationPassageRepository(database);
		await repository.updateAddressee("p1", "u2");
		await repository.updateAddressee("p1", null);
		expect(calls).toEqual([
			{
				sql: expect.stringContaining(
					"SET addressee_user_id = ?, addressee_participant_id = ? WHERE id = ?",
				),
				args: ["u2", null, "p1"],
			},
			{
				sql: expect.stringContaining(
					"SET addressee_user_id = ?, addressee_participant_id = ? WHERE id = ?",
				),
				args: [null, null, "p1"],
			},
		]);
	});

	it("returns null when the passage is absent", async () => {
		const { database } = createDatabase([]);
		expect(
			await new D1ConsultationPassageRepository(database).findById("c1", "p0"),
		).toBeNull();
	});

	it.each([
		{
			name: "reports true when the expected masked text matched and was replaced",
			rows: [{ id: "p1" }],
			expected: true,
		},
		{
			name: "reports false when the stored masked text no longer matches",
			rows: [],
			expected: false,
		},
	])("$name", async ({ rows, expected }) => {
		const { database, calls } = createDatabase(rows);
		const updated = await new D1ConsultationPassageRepository(
			database,
		).compareAndSetMaskedText("p1", "旧", "新");
		expect(updated).toBe(expected);
		expect(calls[0]?.sql).toContain("AND masked_text = ?");
		expect(calls[0]?.args).toEqual(["新", "p1", "旧"]);
	});

	it("updates speaker and expert note with their passage values", async () => {
		const { database, calls } = createDatabase();
		const repository = new D1ConsultationPassageRepository(database);
		await repository.updateSpeaker("p1", {
			kind: "participant",
			participantId: "participant-1",
		});
		await repository.updateSpeaker("p2", null);
		await repository.updateExpertNote("p1", "確認済み");
		await repository.updateExpertNote("p2", null);
		expect(calls.map((call) => call.args)).toEqual([
			["participant", "participant-1", null, "p1"],
			[null, null, null, "p2"],
			["確認済み", "p1"],
			[null, "p2"],
		]);
	});

	it.each([
		{
			name: "a participant speaker",
			row: passageRow({
				speaker_kind: "participant",
				speaker_participant_id: "pa",
			}),
			speaker: { kind: "participant", participantId: "pa" },
		},
		{
			name: "a staff speaker",
			row: passageRow({ speaker_kind: "staff", speaker_user_id: "u1" }),
			speaker: { kind: "staff", userId: "u1" },
		},
		{ name: "no speaker", row: passageRow({}), speaker: null },
	])("maps $name from the row", async ({ row, speaker }) => {
		const { database } = createDatabase([row], { total: 1 });
		const repository = new D1ConsultationPassageRepository(database);
		const page = await repository.listByConsultation("c1", 100, 0);
		expect(page.total).toBe(1);
		expect(page.items[0]).toMatchObject({
			id: "p1",
			startMs: 0,
			endMs: 1000,
			speaker,
		});
	});

	it.each([
		{ name: "no passages", totals: null, expected: 0 },
		{ name: "max sequence 5", totals: { max_sequence: 5 }, expected: 5 },
		{ name: "max sequence null", totals: { max_sequence: null }, expected: 0 },
	])("maxSequence with $name", async ({ totals, expected }) => {
		const { database } = createDatabase([], totals);
		await expect(
			new D1ConsultationPassageRepository(database).maxSequence("c1"),
		).resolves.toBe(expected);
	});

	it("writes passage rows with the speaker split into its columns in one batch", async () => {
		const { database, batches } = createDatabase();
		const row: ConsultationPassage = {
			id: "p1",
			consultationId: "c1",
			recordingId: "r1",
			sequence: 1,
			startMs: 0,
			endMs: 1000,
			text: "本文",
			maskedText: "■■",
			speaker: { kind: "staff", userId: "u1" },
			expertNote: null,
		};
		await new D1ConsultationPassageRepository(database).insertMany([row]);
		expect(batches).toHaveLength(1);
		expect(batches[0]?.[0]?.args).toEqual([
			"p1",
			"c1",
			"r1",
			1,
			0,
			1000,
			"本文",
			"■■",
			"staff",
			null,
			"u1",
			null,
			null,
			null,
		]);
	});

	it("writes nothing for an empty insert", async () => {
		const { database, batches } = createDatabase();
		await new D1ConsultationPassageRepository(database).insertMany([]);
		expect(batches).toEqual([]);
	});
});

describe("D1ConsultationPassageMaskRepository", () => {
	it("finds a mask within its consultation", async () => {
		const { database, calls } = createDatabase([
			{
				id: "m1",
				passage_id: "p1",
				start_char: 2,
				end_char: 4,
				kind: "personName",
				source: "ai",
				decision: "accepted",
			},
		]);
		const result = await new D1ConsultationPassageMaskRepository(
			database,
		).findById("c1", "m1");
		expect(result).toEqual({
			id: "m1",
			passageId: "p1",
			startChar: 2,
			endChar: 4,
			kind: "personName",
			source: "ai",
			decision: "accepted",
		});
		expect(calls[0]?.args).toEqual(["c1", "m1"]);
	});

	it("updates a mask decision", async () => {
		const { database, calls } = createDatabase();
		await new D1ConsultationPassageMaskRepository(database).updateDecision(
			"m1",
			"rejected",
		);
		expect(calls[0]?.args).toEqual(["rejected", "m1"]);
	});
});

describe("D1AiUsageRepository", () => {
	it("reads only workersAi usage rows since the given time and maps their units", async () => {
		const { database, calls } = createDatabase([
			{ operation: "transcription", input_units: 1.5, output_units: 0 },
		]);
		const rows = await new D1AiUsageRepository(
			database,
		).listWorkersAiUsageSince("2026-12-28T15:00:00.000Z");
		expect(rows).toEqual([
			{ operation: "transcription", inputUnits: 1.5, outputUnits: 0 },
		]);
		expect(calls[0]?.sql).toContain("model_id NOT LIKE 'fixture:%'");
		expect(calls[0]?.args).toEqual(["2026-12-28T15:00:00.000Z"]);
	});
});

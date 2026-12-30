import { describe, expect, it } from "vitest";
import type { ConsultationPassageMask } from "../../../domain/consultation/types";
import type { D1RepositoryStatement } from "./D1RepositoryDatabase";
import {
	D1ConsultationPassageRepository,
	type D1BatchDatabase,
} from "./D1ConsultationReviewRepository";

describe("D1ConsultationPassageRepository.updateTextAndMasks", () => {
	it("batches the passage text, masked text, range updates, and removed masks together", async () => {
		const batches: { query: string; args: unknown[] }[][] = [];
		const createStatement = (query: string, args: unknown[] = []) => {
			const statement = {
				query,
				args,
				bind: (...values: unknown[]) => createStatement(query, values),
				all: async () => ({ results: [] }),
				first: async () => null,
				run: async () => ({ success: true }),
			};
			return statement as D1RepositoryStatement;
		};
		const database: D1BatchDatabase = {
			prepare: (query) => createStatement(query),
			batch: async (statements) => {
				batches.push(
					statements.map((statement) => ({
						query: (statement as unknown as { query: string }).query,
						args: (statement as unknown as { args: unknown[] }).args,
					})),
				);
				return [];
			},
		};
		const masks: ConsultationPassageMask[] = [
			{
				id: "mask-kept",
				passageId: "passage-1",
				startChar: 4,
				endChar: 7,
				kind: "personName",
				source: "ai",
				decision: "accepted",
			},
		];
		await new D1ConsultationPassageRepository(database).updateTextAndMasks(
			"passage-1",
			"訂正後",
			"■■■■",
			masks,
			["mask-removed"],
		);
		expect(batches).toHaveLength(1);
		expect(batches[0]).toEqual([
			{
				query:
					"UPDATE consultation_passages SET text = ?, masked_text = ? WHERE id = ?",
				args: ["訂正後", "■■■■", "passage-1"],
			},
			{
				query:
					"UPDATE consultation_passage_masks SET start_char = ?, end_char = ? WHERE id = ? AND passage_id = ?",
				args: [4, 7, "mask-kept", "passage-1"],
			},
			{
				query:
					"DELETE FROM consultation_passage_masks WHERE id = ? AND passage_id = ?",
				args: ["mask-removed", "passage-1"],
			},
		]);
	});
});

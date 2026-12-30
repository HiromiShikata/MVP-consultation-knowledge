import { describe, expect, it } from "vitest";
import {
	savePassageText,
	type PassageTextReviewDeps,
} from "./ConsultationPassageReview";
import {
	InMemoryMasks,
	InMemoryParticipants,
	InMemoryPassages,
} from "./testing/inMemoryConsultationReview";
import {
	consultationOf,
	maskOf,
	passageOf,
} from "./testing/consultationReviewFixtures";

function depsWith(
	passages: InMemoryPassages,
	masks: InMemoryMasks,
): PassageTextReviewDeps {
	return {
		repositories: {
			passages,
			participants: new InMemoryParticipants([]),
			masks,
		},
		staffNameOf: async (userId) => userId,
		addresseeAllowed: async () => true,
		staffSpeakerAllowed: async () => true,
	};
}

describe("savePassageText", () => {
	it("trims, adjusts accepted and rejected masks, and saves both values together", async () => {
		const passages = new InMemoryPassages([
			passageOf({
				id: "passage-1",
				text: "CSV列は北川様と決めます",
				maskedText: "CSV列は■■と決めます",
			}),
		]);
		const masks = new InMemoryMasks([
			maskOf({
				id: "mask-accepted",
				passageId: "passage-1",
				startChar: 5,
				endChar: 7,
			}),
			maskOf({
				id: "mask-rejected",
				passageId: "passage-1",
				startChar: 10,
				endChar: 11,
				decision: "rejected",
			}),
		]);
		const result = await savePassageText(depsWith(passages, masks), {
			consultation: consultationOf(),
			passageId: "passage-1",
			text: " CSV列の順番は北川様と決めます ",
		});
		expect(result).toEqual({
			ok: true,
			value: {
				id: "passage-1",
				text: "CSV列の順番は北川様と決めます",
				maskedText: "CSV列の順番は■■様と決めます",
			},
		});
		expect(passages.textAndMaskUpdates).toEqual([
			{
				passageId: "passage-1",
				text: "CSV列の順番は北川様と決めます",
				maskedText: "CSV列の順番は■■様と決めます",
				masks: [
					expect.objectContaining({
						id: "mask-accepted",
						startChar: 8,
						endChar: 10,
					}),
					expect.objectContaining({
						id: "mask-rejected",
						startChar: 13,
						endChar: 14,
					}),
				],
				removedMaskIds: [],
			},
		]);
	});

	it.each([
		{ name: "empty text", text: "   " },
		{ name: "text above the maximum", text: "a".repeat(1001) },
	])("rejects $name without writing", async ({ text }) => {
		const passages = new InMemoryPassages([passageOf({ id: "passage-1" })]);
		const result = await savePassageText(
			depsWith(passages, new InMemoryMasks([])),
			{ consultation: consultationOf(), passageId: "passage-1", text },
		);
		expect(result).toEqual({
			ok: false,
			failure: { status: "invalidRequest" },
		});
		expect(passages.textAndMaskUpdates).toHaveLength(0);
	});

	it.each([
		{
			name: "wrong status",
			status: "transcribing" as const,
			passageId: "passage-1",
			expected: "stateConflict",
		},
		{
			name: "missing passage",
			status: "awaitingReview" as const,
			passageId: "missing",
			expected: "notFound",
		},
	])("returns $expected for $name", async ({ status, passageId, expected }) => {
		const passages = new InMemoryPassages([passageOf({ id: "passage-1" })]);
		const result = await savePassageText(
			depsWith(passages, new InMemoryMasks([])),
			{ consultation: consultationOf({ status }), passageId, text: "訂正文" },
		);
		expect(result).toEqual({ ok: false, failure: { status: expected } });
		expect(passages.textAndMaskUpdates).toHaveLength(0);
	});
});

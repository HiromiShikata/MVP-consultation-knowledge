import { describe, expect, it, vi } from "vitest";
import { questionAsk } from "./questionAsk";
import { questionGet } from "./questionQuery";
import {
	callerOf,
	inMemoryQuestionPorts,
	stubConsultationAi,
} from "./questionTestDoubles";

const high = {
	passageId: "high-source",
	referenceDocumentId: "high-doc",
	name: "申請規程",
	organizationId: "org",
	sharedToChildOrganizations: false,
	sequence: 1,
	quote: "申請は月末までです。",
	trustSource: {
		kind: "document" as const,
		isCurrentVersion: true,
		isOfficial: true,
	},
};
const low = {
	passageId: "low-source",
	referenceDocumentId: "low-doc",
	name: "申請メモ",
	organizationId: "org",
	sharedToChildOrganizations: false,
	sequence: 1,
	quote: "申請は翌月までです。",
	trustSource: {
		kind: "document" as const,
		isCurrentVersion: null,
		isOfficial: null,
	},
};

function setup() {
	const { ai } = stubConsultationAi({
		answer: async () => ({
			status: "ok",
			answerable: true,
			answerText: "期限の情報に差があります。",
			citedEvidenceIds: ["high-source"],
			conflictingEvidenceIds: [["high-source", "low-source"]],
		}),
	});
	const { ports, state } = inMemoryQuestionPorts({ ai });
	for (const source of [high, low]) {
		state.referenceSources.set(source.passageId, source);
		state.candidates.push({
			kind: "referenceDocumentPassage",
			passageId: source.passageId,
			referenceDocumentId: source.referenceDocumentId,
			name: source.name,
			organizationId: source.organizationId,
			sharedToChildOrganizations: false,
			parentId: source.referenceDocumentId,
			recordedAt: "2026-12-01T00:00:00Z",
			text: source.quote,
			vector: [1, 0],
			trustSource: source.trustSource,
		});
	}
	const insert = ports.questions.insertWithAnswer;
	const save = vi.fn(async (...args: Parameters<typeof insert>) => {
		await insert(...args);
		const stored = state.answers.get(args[0].id);
		if (stored)
			state.answers.set(args[0].id, { ...stored, conflicts: args[4] ?? [] });
	});
	ports.questions.insertWithAnswer = save;
	return { ports, state, save };
}

describe("question conflict round trip", () => {
	it("saves both conflicting IDs and reloads their visible quotes and trust", async () => {
		const { ports, save } = setup();
		await questionAsk(ports, callerOf(), {
			questionId: "question",
			text: "申請期限は？",
		});
		expect(save).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.anything(),
			expect.anything(),
			[["high-source", "low-source"]],
		);
		const detail = await questionGet(ports, callerOf(), "question");
		expect(detail?.conflicts).toEqual([
			{
				first: expect.objectContaining({
					quote: high.quote,
					trust: expect.objectContaining({ level: "high" }),
				}),
				second: expect.objectContaining({
					quote: low.quote,
					trust: expect.objectContaining({ level: "low" }),
				}),
			},
		]);
	});

	it.each(["high-source", "low-source"])(
		"withholds answer and conflicts when %s becomes inaccessible",
		async (hiddenId) => {
			const { ports, state } = setup();
			await questionAsk(ports, callerOf(), {
				questionId: "question",
				text: "申請期限は？",
			});
			state.referenceSources.delete(hiddenId);
			const detail = await questionGet(ports, callerOf(), "question");
			expect(detail?.answer).toBeNull();
			expect(detail?.conflicts ?? []).toEqual([]);
		},
	);
});

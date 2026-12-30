import { describe, expect, it } from "vitest";
import { questionAsk } from "./questionAsk";
import {
	callerOf,
	inMemoryQuestionPorts,
	stubConsultationAi,
} from "./questionTestDoubles";

describe("questionAsk conflicting evidence validation", () => {
	it("does not return an answered result when the AI cites only the lower-trust side of a detected conflict", async () => {
		const { ai } = stubConsultationAi({
			answer: async (input) => {
				expect(input.evidence).toEqual(
					expect.arrayContaining([
						expect.objectContaining({ id: "official", trustLevel: "high" }),
						expect.objectContaining({ id: "unverified", trustLevel: "low" }),
					]),
				);
				return {
					status: "ok",
					answerable: true,
					answerText: "期限は翌月です。",
					citedEvidenceIds: ["unverified"],
					conflictingEvidenceIds: [["official", "unverified"]],
				};
			},
		});
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push(
			{
				kind: "referenceDocumentPassage",
				passageId: "official",
				referenceDocumentId: "document-1",
				name: "申請規程",
				organizationId: "sales",
				sharedToChildOrganizations: false,
				parentId: "document-1",
				recordedAt: "2026-12-01T00:00:00.000Z",
				text: "申請期限は月末です。",
				vector: [1, 0],
				trustSource: {
					kind: "document",
					isCurrentVersion: true,
					isOfficial: true,
				},
			},
			{
				kind: "consultationPassage",
				passageId: "unverified",
				consultationId: "consultation-1",
				consultationTitle: "申請の相談",
				organizationId: "sales",
				assigneeUserId: "staff-1",
				parentId: "consultation-1",
				recordedAt: "2026-12-01T00:00:00.000Z",
				text: "申請期限は翌月です。",
				vector: [1, 0],
				trustSource: {
					kind: "statement",
					experienceYears: null,
					speakerUserId: null,
					confirmedByUserId: null,
				},
			},
		);
		const result = await questionAsk(ports, callerOf(), {
			questionId: "question-1",
			text: "申請期限はいつですか？",
		});
		expect(result.status === "created" && result.detail.status).not.toBe(
			"answered",
		);
		expect(state.answers.get("question-1")?.answer.status).not.toBe("answered");
	});
});

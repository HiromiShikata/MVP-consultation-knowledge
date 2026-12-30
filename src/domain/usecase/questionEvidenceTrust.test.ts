import { describe, expect, it } from "vitest";
import { questionAsk } from "./questionAsk";
import {
	callerOf,
	inMemoryQuestionPorts,
	stubConsultationAi,
} from "./questionTestDoubles";

const candidate = (passageId: string) => ({
	kind: "consultationPassage" as const,
	passageId,
	consultationId: `consultation-${passageId}`,
	consultationTitle: "勤怠サービスの営業相談",
	organizationId: "sales",
	assigneeUserId: "seller",
	parentId: `consultation-${passageId}`,
	recordedAt: "2026-12-01T00:00:00.000Z",
	text: `${passageId} の経費精算の説明`,
	vector: [1, 0],
});

const statement = {
	kind: "statement" as const,
	experienceYears: 4,
	speakerUserId: "seller",
	confirmedByUserId: "accountant",
};

describe("questionAsk evidence trust", () => {
	it.each([
		{ minimumExperienceYears: 3, expected: "high" },
		{ minimumExperienceYears: 5, expected: "low" },
	])(
		"passes trust calculated with the tenant threshold $minimumExperienceYears",
		async ({ minimumExperienceYears, expected }) => {
			const received: unknown[] = [];
			const { ai } = stubConsultationAi({
				answer: async (input) => {
					received.push(...input.evidence);
					return {
						status: "ok",
						answerable: false,
						answerText: null,
						citedEvidenceIds: [],
					};
				},
			});
			const { ports, state } = inMemoryQuestionPorts({ ai });
			state.candidates.push({
				...candidate("experienced"),
				trustSource: statement,
			});
			state.candidates.push(candidate("legacy"));
			await questionAsk(
				ports,
				{ ...callerOf(), minimumExperienceYears },
				{
					questionId: "question-1",
					text: "経費の精算期限はいつですか",
				},
			);
			expect(received).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ id: "experienced", trustLevel: expected }),
					expect.objectContaining({ id: "legacy", trustLevel: "low" }),
				]),
			);
		},
	);

	it("omits evidence outside the caller's permitted organization from the AI request", async () => {
		const received: unknown[] = [];
		const { ai } = stubConsultationAi({
			answer: async (input) => {
				received.push(...input.evidence);
				return {
					status: "ok",
					answerable: false,
					answerText: null,
					citedEvidenceIds: [],
				};
			},
		});
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push({ ...candidate("visible"), trustSource: statement });
		state.candidates.push({
			...candidate("hidden"),
			organizationId: "accounting",
			trustSource: statement,
		});
		await questionAsk(
			ports,
			callerOf({
				askScope: { kind: "organizations", organizationIds: ["sales"] },
			}),
			{
				questionId: "question-1",
				text: "経費の精算期限はいつですか",
			},
		);
		expect(received).toHaveLength(1);
		expect(received[0]).toMatchObject({ id: "visible", trustLevel: "high" });
	});
});

describe("questionAsk source labels", () => {
	it("supplies the visible staff speaker and document names without exposing a participant name", async () => {
		const received: { id: string; sourceName?: string | null }[] = [];
		const { ai } = stubConsultationAi({
			answer: async (input) => {
				received.push(...input.evidence);
				return {
					status: "ok",
					answerable: false,
					answerText: null,
					citedEvidenceIds: [],
				};
			},
		});
		const { ports, state } = inMemoryQuestionPorts({ ai });
		state.candidates.push({ ...candidate("staff"), trustSource: statement });
		state.candidates.push({
			...candidate("participant"),
			trustSource: { ...statement, speakerUserId: null },
		});
		state.candidates.push({
			kind: "referenceDocumentPassage",
			passageId: "doc",
			referenceDocumentId: "d",
			name: "申請規程",
			organizationId: "sales",
			sharedToChildOrganizations: false,
			parentId: "d",
			recordedAt: "2026-12-01T00:00:00.000Z",
			text: "規程の説明",
			vector: [1, 0],
		});
		for (const [id, speakerName] of [
			["staff", "担当者"],
			["participant", "非公開の氏名"],
		]) {
			state.consultationSources.set(id, {
				passageId: id,
				consultationId: `consultation-${id}`,
				consultationTitle: "相談",
				organizationId: "sales",
				assigneeUserId: "seller",
				startMs: 0,
				speakerName,
				quote: "説明",
				screenCapture: null,
			});
		}
		await questionAsk(ports, callerOf(), { questionId: "q", text: "質問" });
		expect(received).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ id: "staff", sourceName: "担当者" }),
				expect.objectContaining({ id: "participant", sourceName: null }),
				expect.objectContaining({ id: "doc", sourceName: "申請規程" }),
			]),
		);
	});
});

import { describe, expect, it } from "vitest";
import {
	saveConsultationSummary,
	type SummaryFields,
} from "./ConsultationSummaryReview";
import { InMemorySummaries } from "./testing/inMemoryConsultationReview";
import {
	consultationOf,
	NOW_ISO,
	summaryOf,
} from "./testing/consultationReviewFixtures";

const fields: SummaryFields = {
	desireText: "白い勤怠設定",
	decisionText: "代替の部材で対応",
	decisionReasonText: "入荷状況による",
	nextActionText: "見積もりを更新",
};

describe("saveConsultationSummary", () => {
	const cases: {
		name: string;
		status: "awaitingReview" | "confirmed";
		input: SummaryFields;
		expectedFailure?: string;
		expectWrite: boolean;
	}[] = [
		{
			name: "a new summary is saved as staff",
			status: "awaitingReview",
			input: fields,
			expectWrite: true,
		},
		{
			name: "a field over 500 characters is an invalid request",
			status: "awaitingReview",
			input: { ...fields, nextActionText: "あ".repeat(501) },
			expectedFailure: "invalidRequest",
			expectWrite: false,
		},
		{
			name: "a confirmed consultation is a state conflict",
			status: "confirmed",
			input: fields,
			expectedFailure: "stateConflict",
			expectWrite: false,
		},
	];
	it.each(cases)(
		"$name",
		async ({ status, input, expectedFailure, expectWrite }) => {
			const summaries = new InMemorySummaries(summaryOf());
			const result = await saveConsultationSummary(
				{ repositories: { summaries }, nowIso: () => NOW_ISO },
				{
					consultation: consultationOf({ status }),
					fields: input,
					updatedByUserId: "user-reviewer",
				},
			);
			if (expectedFailure !== undefined)
				expect(result).toEqual({
					ok: false,
					failure: { status: expectedFailure },
				});
			else
				expect(result).toEqual({
					ok: true,
					value: expect.objectContaining({
						source: "staff",
						updatedByUserId: "user-reviewer",
						updatedAt: NOW_ISO,
					}),
				});
			expect(summaries.upserts > 0).toBe(expectWrite);
		},
	);

	it("does not write again for the same staff content", async () => {
		const summaries = new InMemorySummaries(
			summaryOf({
				...fields,
				source: "staff",
				updatedByUserId: "user-reviewer",
			}),
		);
		const result = await saveConsultationSummary(
			{ repositories: { summaries }, nowIso: () => NOW_ISO },
			{
				consultation: consultationOf(),
				fields,
				updatedByUserId: "user-reviewer",
			},
		);
		expect(result.ok).toBe(true);
		expect(summaries.upserts).toBe(0);
	});
});

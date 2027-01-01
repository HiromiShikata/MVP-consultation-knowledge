import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { QuestionDetail } from "../../domain/questionDetail";
import QuestionAnswerCard from "./QuestionAnswerCard";

afterEach(cleanup);

const detail: QuestionDetail = {
	id: "question-1",
	text: "申請期限はいつですか？",
	askedAt: "2026-12-01T10:00:00.000Z",
	status: "answered",
	answer: { text: "月末です。" },
	citations: [
		{
			kind: "referenceDocumentPassage",
			referenceDocumentId: "document-1",
			name: "申請の案内",
			sequence: 1,
			quote: "申請期限は月末です。",
			trust: { level: "low", reason: "出典の確認結果" },
		},
	],
	citationsRemoved: false,
	expired: false,
};

describe("QuestionAnswerCard trust warning", () => {
	it("shows the trust label and low-experience warning", () => {
		render(<QuestionAnswerCard tenantSlug="sample" detail={detail} />);

		expect(screen.getByText("信頼度 低")).toBeInTheDocument();
		expect(
			screen.getByText("経験年数が基準以上の担当者への確認を推奨"),
		).toBeInTheDocument();
	});
});

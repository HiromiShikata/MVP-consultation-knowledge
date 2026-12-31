import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
	QuestionCitation,
	QuestionDetail,
} from "../../domain/questionDetail";
import QuestionAnswerCard from "./QuestionAnswerCard";

afterEach(cleanup);

const citation = (level: "high" | "medium" | "low"): QuestionCitation => ({
	kind: "referenceDocumentPassage",
	referenceDocumentId: `document-${level}`,
	name: "申請の案内",
	sequence: 1,
	quote: "申請期限は月末です。",
	trust: { level, reason: "出典の確認結果" },
});

const detail = (overrides: Partial<QuestionDetail> = {}): QuestionDetail => ({
	id: "question-1",
	text: "申請期限はいつですか？",
	askedAt: "2026-12-01T10:00:00.000Z",
	status: "answered",
	answer: { text: "月末です。" },
	citations: [citation("low")],
	citationsRemoved: false,
	expired: false,
	...overrides,
});

const warning = "経験年数が基準以上の担当者への確認を推奨";

describe("QuestionAnswerCard low-trust warning", () => {
	it("places the warning before the answer when all evidence is low trust", () => {
		render(<QuestionAnswerCard tenantSlug="sample" detail={detail()} />);
		const notice = screen.getByText(warning);
		const answer = screen.getByText("月末です。");
		expect(
			notice.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it.each(["medium", "high"] as const)(
		"does not warn when evidence includes %s trust",
		(level) => {
			render(
				<QuestionAnswerCard
					tenantSlug="sample"
					detail={detail({ citations: [citation("low"), citation(level)] })}
				/>,
			);
			expect(screen.queryByText(warning)).toBeNull();
			expect(screen.getByText("月末です。")).toBeTruthy();
		},
	);

	it("does not warn when there are no citations", () => {
		render(
			<QuestionAnswerCard
				tenantSlug="sample"
				detail={detail({ citations: [] })}
			/>,
		);
		expect(screen.queryByText(warning)).toBeNull();
	});

	it.each([{ expired: true }, { citationsRemoved: true }, { answer: null }])(
		"does not warn when the answer is hidden: %o",
		(overrides) => {
			render(
				<QuestionAnswerCard tenantSlug="sample" detail={detail(overrides)} />,
			);
			expect(screen.queryByText(warning)).toBeNull();
			expect(screen.queryByText("月末です。")).toBeNull();
		},
	);
});

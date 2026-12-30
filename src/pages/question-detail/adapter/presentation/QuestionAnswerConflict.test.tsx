import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import QuestionAnswerCard from "./QuestionAnswerCard";

afterEach(cleanup);

describe("QuestionAnswerCard evidence conflicts", () => {
	it("labels conflicting quotations and shows the trust level of each", () => {
		const detail = {
			id: "question-1",
			text: "申請期限はいつですか？",
			askedAt: "2026-12-01T10:00:00.000Z",
			status: "answered" as const,
			answer: { text: "情報に差があります。" },
			citations: [],
			citationsRemoved: false,
			expired: false,
			conflicts: [
				{
					first: {
						quote: "申請期限は月末です。",
						trust: { level: "high" as const, reason: "最新版の公式資料です" },
					},
					second: {
						quote: "申請期限は翌月です。",
						trust: {
							level: "low" as const,
							reason: "確認された記録がありません",
						},
					},
				},
			],
		};
		const { container } = render(
			<QuestionAnswerCard tenantSlug="sample" detail={detail} />,
		);
		expect(screen.getByText(/食い違い/)).toBeTruthy();
		expect(screen.getByText(/申請期限は月末です。/)).toBeTruthy();
		expect(screen.getByText(/申請期限は翌月です。/)).toBeTruthy();
		expect(container.textContent).toMatch(/高/);
		expect(container.textContent).toMatch(/低/);
	});
});

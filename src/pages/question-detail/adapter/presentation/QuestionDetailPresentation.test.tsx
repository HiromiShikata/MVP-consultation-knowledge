import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuestionDetail } from "../../domain/questionDetail";
import EvidenceCard from "./EvidenceCard";
import QuestionAnswerCard from "./QuestionAnswerCard";

afterEach(cleanup);

const detail = (overrides: Partial<QuestionDetail>): QuestionDetail => ({
	id: "q-1",
	text: "取込順は？",
	askedAt: "2026-01-28T00:42:00.000Z",
	status: "answered",
	answer: { text: "保護者の隣です。" },
	citations: [],
	citationsRemoved: false,
	expired: false,
	...overrides,
});

describe("QuestionAnswerCard", () => {
	const cases: {
		name: string;
		overrides: Partial<QuestionDetail>;
		message: string | null;
	}[] = [
		{
			name: "shows no notice for an answer with evidence",
			overrides: {},
			message: null,
		},
		{
			name: "shows the no-evidence notice",
			overrides: { status: "noEvidence", answer: null },
			message: "根拠が見つからないため回答できません",
		},
		{
			name: "shows the expiry notice",
			overrides: { answer: null, expired: true },
			message: "回答は保存期間の経過により削除されました",
		},
		{
			name: "shows the removed-evidence notice instead of the answer",
			overrides: { answer: null, citationsRemoved: true },
			message: "根拠の一部を見る権限がなくなったため、回答を表示できません",
		},
	];
	it.each(cases)("$name", ({ overrides, message }) => {
		render(
			<QuestionAnswerCard
				tenantSlug="sample-kintai"
				detail={detail(overrides)}
			/>,
		);
		if (message === null)
			expect(
				screen.queryByText(/根拠が見つからない|保存期間|閲覧できなく/),
			).toBeNull();
		else expect(screen.getByText(message)).toBeTruthy();
	});

	it("shows the answer text when there is one", () => {
		render(
			<QuestionAnswerCard tenantSlug="sample-kintai" detail={detail({})} />,
		);
		expect(screen.getByText("保護者の隣です。")).toBeTruthy();
	});
});

describe("EvidenceCard", () => {
	const citation = (passageId: string) => ({
		kind: "consultationPassage" as const,
		consultationId: "c-1",
		consultationTitle: "開始時期・勤怠データ移行・価格相談",
		passageId,
		startMs: 18000,
		timeLabel: "00:18",
		speakerName: "青木",
		quote: "保護者の隣が安心です",
		screenCapture: null,
	});

	it("shows all evidence items with the speaker and time", () => {
		render(
			<EvidenceCard
				tenantSlug="sample-kintai"
				citations={[citation("a"), citation("b"), citation("c"), citation("d")]}
			/>,
		);
		expect(screen.getByText("根拠 4 件")).toBeTruthy();
		expect(screen.getAllByText("「保護者の隣が安心です」")).toHaveLength(4);
		expect(screen.getAllByText("青木").length).toBeGreaterThanOrEqual(4);
	});

	it("opens the consultation passage in the app without a page load", () => {
		const push = vi.spyOn(history, "pushState");
		render(
			<EvidenceCard
				tenantSlug="sample-kintai"
				citations={[citation("cp-1")]}
			/>,
		);
		fireEvent.click(
			screen.getByText("開始時期・勤怠データ移行・価格相談を開く"),
		);
		expect(push).toHaveBeenCalledWith(
			null,
			"",
			"/t/sample-kintai/consultations/c-1?tab=transcript&passage=cp-1",
		);
		push.mockRestore();
	});
});

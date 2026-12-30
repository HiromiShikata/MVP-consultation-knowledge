import type { Meta, StoryObj } from "@storybook/react-vite";
import type { QuestionDetail } from "../../domain/questionDetail";
import QuestionAnswerCard from "./QuestionAnswerCard";
import "./QuestionDetail.css";

const base: QuestionDetail = {
	id: "question-1",
	text: "申請期限はいつですか？",
	askedAt: "2026-12-01T10:00:00Z",
	status: "answered",
	answer: { text: "申請は月末までです。" },
	citations: [],
	citationsRemoved: false,
	expired: false,
};
const meta: Meta<typeof QuestionAnswerCard> = {
	title: "QuestionDetail/QuestionAnswerCard",
	component: QuestionAnswerCard,
	args: { tenantSlug: "sample-kintai", detail: base },
};
export default meta;
export const Answered: StoryObj<typeof QuestionAnswerCard> = {};
export const LowTrust: StoryObj<typeof QuestionAnswerCard> = {
	args: {
		detail: {
			...base,
			citations: [
				{
					kind: "referenceDocumentPassage",
					referenceDocumentId: "document-1",
					name: "申請メモ",
					sequence: 1,
					quote: "申請は月末までです。",
					trust: { level: "low", reason: "確認された記録がありません。" },
				},
			],
		},
	},
};
export const Conflict: StoryObj<typeof QuestionAnswerCard> = {
	args: {
		detail: {
			...base,
			conflicts: [
				{
					first: {
						quote: "申請は月末までです。",
						trust: { level: "high", reason: "現在の版の公式資料です。" },
					},
					second: {
						quote: "申請は翌月までです。",
						trust: { level: "low", reason: "確認された記録がありません。" },
					},
				},
			],
		},
	},
};
export const NoEvidence: StoryObj<typeof QuestionAnswerCard> = {
	args: { detail: { ...base, status: "noEvidence", answer: null } },
};
export const CitationsRemoved: StoryObj<typeof QuestionAnswerCard> = {
	args: { detail: { ...base, answer: null, citationsRemoved: true } },
};
export const Expired: StoryObj<typeof QuestionAnswerCard> = {
	args: { detail: { ...base, answer: null, expired: true } },
};

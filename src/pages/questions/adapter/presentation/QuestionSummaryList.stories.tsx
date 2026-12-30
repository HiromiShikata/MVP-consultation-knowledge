import type { Meta, StoryObj } from "@storybook/react-vite";
import QuestionSummaryList from "./QuestionSummaryList";

const meta: Meta<typeof QuestionSummaryList> = {
	title: "Questions/QuestionSummaryList",
	component: QuestionSummaryList,
	args: {
		tenantSlug: "sample-kintai",
		questions: [
			{
				id: "3f2b8c1e-2d4a-4b6e-9a1f-0c7d5e8f9a10",
				text: "小さなお子様が参加する相談の取込順",
				askedAt: "2026-01-28T00:42:00.000Z",
				status: "answered",
				answerPreview: "お子様は保護者の隣に配置します。",
			},
			{
				id: "3f2b8c1e-2d4a-4b6e-9a1f-0c7d5e8f9a11",
				text: "参加人数の変更期限",
				askedAt: "2026-01-27T03:10:00.000Z",
				status: "noEvidence",
				answerPreview: null,
			},
		],
	},
};

export default meta;

export const Default: StoryObj<typeof QuestionSummaryList> = {};

export const Empty: StoryObj<typeof QuestionSummaryList> = {
	args: { questions: [] },
};

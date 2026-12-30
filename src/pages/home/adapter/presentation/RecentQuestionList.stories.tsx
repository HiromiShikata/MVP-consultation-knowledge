import type { Meta, StoryObj } from "@storybook/react-vite";
import RecentQuestionList from "./RecentQuestionList";

const meta: Meta<typeof RecentQuestionList> = {
	title: "Home/RecentQuestionList",
	component: RecentQuestionList,
	args: {
		tenantSlug: "sample-kintai",
		items: [
			{
				id: "q1",
				text: "小さなお子様が参加する相談の取込順",
				askedAt: "2026-01-28T00:42:00.000Z",
				status: "answered",
			},
			{
				id: "q2",
				text: "勤怠クラウドの割引額はいくらですか",
				askedAt: "2026-01-27T07:05:00.000Z",
				status: "noEvidence",
			},
		],
	},
};

export default meta;
type Story = StoryObj<typeof RecentQuestionList>;

export const WithItems: Story = {};
export const Empty: Story = { args: { items: [] } };

import type { Meta, StoryObj } from "@storybook/react-vite";
import AwaitingReviewList from "./AwaitingReviewList";

const meta: Meta<typeof AwaitingReviewList> = {
	title: "Home/AwaitingReviewList",
	component: AwaitingReviewList,
	args: {
		tenantSlug: "sample-kintai",
		items: [
			{
				id: "c1",
				title: "顧客 担当A 相談のご相談",
				scheduledAt: "2026-01-28T01:00:00.000Z",
				assignee: { id: "u1", name: "青木" },
				organization: { id: "o1", name: "本社" },
				durationMs: 2520000,
				status: "awaitingReview",
				failureCode: null,
			},
		],
	},
};

export default meta;
type Story = StoryObj<typeof AwaitingReviewList>;

export const WithItems: Story = {};
export const Empty: Story = { args: { items: [] } };

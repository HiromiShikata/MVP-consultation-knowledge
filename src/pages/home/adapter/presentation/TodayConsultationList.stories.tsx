import type { Meta, StoryObj } from "@storybook/react-vite";
import TodayConsultationList from "./TodayConsultationList";

const meta: Meta<typeof TodayConsultationList> = {
	title: "Home/TodayConsultationList",
	component: TodayConsultationList,
	args: {
		tenantSlug: "sample-kintai",
		date: "1月28日（木）",
		items: [
			{
				id: "c1",
				title: "顧客 担当B 相談のご相談",
				scheduledAt: "2026-01-28T00:00:00.000Z",
				assignee: { id: "u1", name: "西村" },
				organization: { id: "o1", name: "本社" },
				durationMs: null,
				status: "registered",
				failureCode: null,
			},
		],
	},
};

export default meta;
type Story = StoryObj<typeof TodayConsultationList>;

export const WithItems: Story = {};
export const Empty: Story = { args: { items: [] } };

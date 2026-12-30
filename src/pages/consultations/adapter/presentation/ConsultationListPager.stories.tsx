import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsultationListPager from "./ConsultationListPager";

const meta: Meta<typeof ConsultationListPager> = {
	title: "Consultations/ConsultationListPager",
	component: ConsultationListPager,
	args: {
		tenantSlug: "sample-kintai",
		query: { tab: "all", q: "", offset: 20 },
		total: 45,
	},
};

export default meta;
type Story = StoryObj<typeof ConsultationListPager>;

export const Middle: Story = {};
export const SinglePage: Story = {
	args: { total: 3, query: { tab: "all", q: "", offset: 0 } },
};

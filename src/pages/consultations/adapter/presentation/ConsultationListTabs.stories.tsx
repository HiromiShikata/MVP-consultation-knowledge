import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsultationListTabs from "./ConsultationListTabs";

const meta: Meta<typeof ConsultationListTabs> = {
	title: "Consultations/ConsultationListTabs",
	component: ConsultationListTabs,
	args: {
		tenantSlug: "sample-kintai",
		query: { tab: "all", q: "", offset: 0 },
		counts: { all: 8, awaitingReview: 3, confirmed: 5 },
	},
};

export default meta;
type Story = StoryObj<typeof ConsultationListTabs>;

export const AllSelected: Story = {};
export const ConfirmedSelected: Story = {
	args: { query: { tab: "confirmed", q: "", offset: 0 } },
};

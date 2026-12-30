import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsultationListView from "./ConsultationListView";

const data = {
	items: [
		{
			id: "c1",
			title: "顧客 担当A 相談のご相談",
			scheduledAt: "2026-12-28T01:00:00.000Z",
			assignee: { id: "u1", name: "青木" },
			organization: { id: "o1", name: "本社" },
			durationMs: 2520000,
			status: "awaitingReview" as const,
			failureCode: null,
		},
	],
	total: 1,
	limit: 20,
	offset: 0,
	counts: { all: 1, awaitingReview: 1, confirmed: 0 },
};

const meta: Meta<typeof ConsultationListView> = {
	title: "Consultations/ConsultationListView",
	component: ConsultationListView,
	args: {
		state: { status: "ready", data },
		tenantSlug: "sample-kintai",
		query: { tab: "all", q: "", offset: 0 },
		canRecord: true,
		onRetry: () => undefined,
		onSearch: () => undefined,
	},
};

export default meta;
type Story = StoryObj<typeof ConsultationListView>;

export const Ready: Story = {};
export const Loading: Story = { args: { state: { status: "loading" } } };
export const Failed: Story = { args: { state: { status: "failed" } } };
export const Forbidden: Story = { args: { state: { status: "forbidden" } } };
export const Empty: Story = {
	args: {
		state: {
			status: "ready",
			data: {
				...data,
				items: [],
				total: 0,
				counts: { all: 0, awaitingReview: 0, confirmed: 0 },
			},
		},
	},
};

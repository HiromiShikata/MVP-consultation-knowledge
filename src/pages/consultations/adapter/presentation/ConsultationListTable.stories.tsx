import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsultationListTable from "./ConsultationListTable";

const meta: Meta<typeof ConsultationListTable> = {
	title: "Consultations/ConsultationListTable",
	component: ConsultationListTable,
	args: {
		tenantSlug: "sample-kintai",
		rows: [
			{
				id: "c1",
				title: "顧客 担当A 相談のご相談",
				scheduledAt: "2026-12-28T01:00:00.000Z",
				assignee: { id: "u1", name: "青木" },
				organization: { id: "o1", name: "本社" },
				durationMs: 2520000,
				status: "awaitingReview",
				failureCode: null,
			},
			{
				id: "c2",
				title: "顧客 担当C 相談のご相談",
				scheduledAt: "2026-12-27T06:00:00.000Z",
				assignee: { id: "u2", name: "西村" },
				organization: { id: "o2", name: "西支店" },
				durationMs: null,
				status: "failed",
				failureCode: "transcriptionUnavailable",
			},
		],
	},
};

export default meta;
type Story = StoryObj<typeof ConsultationListTable>;

export const Default: Story = {};

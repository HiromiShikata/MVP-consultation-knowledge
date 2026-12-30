import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsultationStatusBadge from "./ConsultationStatusBadge";

const meta: Meta<typeof ConsultationStatusBadge> = {
	title: "Consultations/ConsultationStatusBadge",
	component: ConsultationStatusBadge,
	args: { status: "awaitingReview", failureCode: null },
};

export default meta;
type Story = StoryObj<typeof ConsultationStatusBadge>;

export const AwaitingReview: Story = {};
export const Confirmed: Story = { args: { status: "confirmed" } };
export const Failed: Story = {
	args: { status: "failed", failureCode: "transcriptionUnavailable" },
};

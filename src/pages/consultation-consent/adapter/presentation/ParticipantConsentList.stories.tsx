import type { Meta, StoryObj } from "@storybook/react-vite";
import ParticipantConsentList from "./ParticipantConsentList";

const meta: Meta<typeof ParticipantConsentList> = {
	title: "ConsultationConsent/ParticipantConsentList",
	component: ParticipantConsentList,
	args: {
		busy: false,
		onDecide: () => undefined,
		participants: [
			{
				id: "p1",
				displayName: "顧客 担当A",
				position: 1,
				consent: { decision: "granted" },
			},
			{
				id: "p2",
				displayName: "顧客 担当B",
				position: 2,
				consent: { decision: "pending" },
			},
		],
	},
};

export default meta;
type Story = StoryObj<typeof ParticipantConsentList>;

export const Mixed: Story = {};

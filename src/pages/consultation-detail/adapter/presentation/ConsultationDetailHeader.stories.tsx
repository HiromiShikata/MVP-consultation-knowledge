import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsultationDetailHeader from "./ConsultationDetailHeader";

const meta: Meta<typeof ConsultationDetailHeader> = {
	title: "ConsultationDetail/ConsultationDetailHeader",
	component: ConsultationDetailHeader,
	args: {
		title: "領収書紛失とメール請求書の保存",
		statusLabel: "確認待ち",
		canConfirm: true,
		confirming: false,
		gaps: [],
		onConfirm: () => undefined,
	},
};

export default meta;

export const ReadyToConfirm: StoryObj<typeof ConsultationDetailHeader> = {};
export const WithUnresolved: StoryObj<typeof ConsultationDetailHeader> = {
	args: { gaps: ["speakers", "summary"] },
};
export const ReadOnly: StoryObj<typeof ConsultationDetailHeader> = {
	args: { statusLabel: "確認済み", canConfirm: false },
};

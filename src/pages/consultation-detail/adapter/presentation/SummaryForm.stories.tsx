import type { Meta, StoryObj } from "@storybook/react-vite";
import SummaryForm from "./SummaryForm";

const meta: Meta<typeof SummaryForm> = {
	title: "ConsultationDetail/SummaryForm",
	component: SummaryForm,
	args: {
		initial: {
			desireText: "白を基調にした勤怠設定。先方が希望していた資料も添えたい",
			decisionText: "白を基調に、青系の花を差し色で入れる",
			decisionReasonText: "先方が希望していた資料を入れたいというご希望のため",
			nextActionText: "在庫状況を確認し、代替品も併記して見積もりを更新",
		},
		canEdit: true,
		busy: false,
		onSave: () => undefined,
	},
};

export default meta;

export const Editable: StoryObj<typeof SummaryForm> = {};
export const ReadOnly: StoryObj<typeof SummaryForm> = {
	args: { canEdit: false },
};

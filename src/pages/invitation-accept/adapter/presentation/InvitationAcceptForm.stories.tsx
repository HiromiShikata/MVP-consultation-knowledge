import type { Meta, StoryObj } from "@storybook/react-vite";
import InvitationAcceptForm from "./InvitationAcceptForm";

const meta: Meta<typeof InvitationAcceptForm> = {
	title: "InvitationAccept/InvitationAcceptForm",
	component: InvitationAcceptForm,
	args: {
		invitation: {
			name: "山田 花子",
			email: "hanako@example.com",
			tenantName: "勤怠サービス（見本）",
		},
		errorMessage: null,
		busy: false,
		onSubmit: () => undefined,
	},
};

export default meta;

export const Default: StoryObj<typeof InvitationAcceptForm> = {};

export const WithError: StoryObj<typeof InvitationAcceptForm> = {
	args: { errorMessage: "招待の受け入れに失敗しました" },
};

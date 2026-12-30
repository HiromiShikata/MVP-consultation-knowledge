import type { Meta, StoryObj } from "@storybook/react-vite";
import AccountForm from "./AccountForm";

const meta: Meta<typeof AccountForm> = {
	title: "Account/AccountForm",
	component: AccountForm,
	args: {
		name: "山田 花子",
		email: "hanako@example.com",
		tenantName: "勤怠サービス（見本）",
		errorMessage: null,
		busy: false,
		onSubmit: () => undefined,
	},
};

export default meta;

export const Default: StoryObj<typeof AccountForm> = {};

export const WithError: StoryObj<typeof AccountForm> = {
	args: { errorMessage: "現在のパスワードが正しくありません" },
};

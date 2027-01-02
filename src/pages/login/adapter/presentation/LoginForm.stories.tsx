import type { Meta, StoryObj } from "@storybook/react-vite";
import LoginForm from "./LoginForm";

const meta: Meta<typeof LoginForm> = {
	title: "Login/LoginForm",
	component: LoginForm,
	args: { onSubmit: () => undefined, errorMessage: null, busy: false },
};

export default meta;

export const Default: StoryObj<typeof LoginForm> = {};

export const WithError: StoryObj<typeof LoginForm> = {
	args: { errorMessage: "メールアドレスかパスワードが正しくありません" },
};

export const WithPasswordReset: StoryObj<typeof LoginForm> = {
	args: { passwordResetEnabled: true },
};

export const WithPaidSignUp: StoryObj<typeof LoginForm> = {
	args: {
		passwordResetEnabled: true,
		paidSignUpEnabled: true,
		onSsoStart: () => undefined,
	},
};

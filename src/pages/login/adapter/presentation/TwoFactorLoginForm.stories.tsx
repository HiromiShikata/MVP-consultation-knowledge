import type { Meta, StoryObj } from "@storybook/react-vite";
import TwoFactorLoginForm from "./TwoFactorLoginForm";

const meta: Meta<typeof TwoFactorLoginForm> = {
	title: "Login/TwoFactorLoginForm",
	component: TwoFactorLoginForm,
	args: { onSubmit: () => undefined, errorMessage: null, busy: false },
};

export default meta;

export const Default: StoryObj<typeof TwoFactorLoginForm> = {};

export const WithError: StoryObj<typeof TwoFactorLoginForm> = {
	args: { errorMessage: "認証コードが正しくないか、期限が切れています" },
};

export const Locked: StoryObj<typeof TwoFactorLoginForm> = {
	args: {
		errorMessage: "続けて間違えたため、しばらく待ってからやり直してください",
	},
};

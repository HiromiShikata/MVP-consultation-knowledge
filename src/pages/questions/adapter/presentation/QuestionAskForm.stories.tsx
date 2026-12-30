import type { Meta, StoryObj } from "@storybook/react-vite";
import QuestionAskForm from "./QuestionAskForm";

const meta: Meta<typeof QuestionAskForm> = {
	title: "Questions/QuestionAskForm",
	component: QuestionAskForm,
	args: { busy: false, errorMessage: null, onSubmit: () => {} },
};

export default meta;

export const Default: StoryObj<typeof QuestionAskForm> = {};

export const Sending: StoryObj<typeof QuestionAskForm> = {
	args: { busy: true },
};

export const Failed: StoryObj<typeof QuestionAskForm> = {
	args: { errorMessage: "サーバーエラー（503）" },
};

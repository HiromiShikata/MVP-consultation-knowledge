import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsultationNewForm from "./ConsultationNewForm";

const options = {
	assignees: [
		{ id: "u1", name: "青木", organization: { id: "o1", name: "本社 相談部" } },
		{
			id: "u2",
			name: "西村",
			organization: { id: "o2", name: "西支店 相談部" },
		},
	],
	organizations: [
		{ id: "o1", name: "本社 相談部" },
		{ id: "o2", name: "西支店 相談部" },
	],
	referenceDocuments: [{ id: "d1", name: "勤怠クラウド料金案内" }],
};

const meta: Meta<typeof ConsultationNewForm> = {
	title: "ConsultationNew/ConsultationNewForm",
	component: ConsultationNewForm,
	args: {
		options,
		form: {
			title: "",
			assigneeUserId: "",
			organizationId: "",
			referenceDocumentIds: [],
			plannedMicrophone: "builtin",
			plannedCaptureSource: "fullScreen",
			participantNames: [""],
		},
		errors: {},
		micLevel: { status: "detecting", level: 40 },
		busy: false,
		submitError: null,
		onChange: () => undefined,
		onCancel: () => undefined,
		onSubmit: () => undefined,
	},
};

export default meta;
type Story = StoryObj<typeof ConsultationNewForm>;

export const Empty: Story = {};
export const WithErrors: Story = {
	args: {
		errors: {
			title: "相談名は 1 字以上 100 字以内で入力してください",
			participants: "同CSV列者は 1 人以上 10 人以内で入力してください",
		},
		micLevel: { status: "unavailable" },
	},
};
export const Busy: Story = { args: { busy: true } };

import type { Meta, StoryObj } from "@storybook/react-vite";
import UserForm from "./UserForm";

const meta: Meta<typeof UserForm> = {
	title: "SettingsUsers/UserForm",
	component: UserForm,
	args: {
		initial: null,
		organizations: [
			{ id: "o1", name: "本社" },
			{ id: "o2", name: "東支店" },
		],
		roles: [
			{ id: "r1", name: "相談担当" },
			{ id: "r2", name: "確認担当" },
		],
		busy: false,
		errorMessage: null,
		submitLabel: "招待を発行",
		emailEditable: true,
		onSubmit: () => undefined,
	},
};

export default meta;

export const New: StoryObj<typeof UserForm> = {};

export const EditExisting: StoryObj<typeof UserForm> = {
	args: {
		initial: {
			name: "山田 花子",
			email: "hanako@example.com",
			organizationId: "o1",
			roleIds: ["r1"],
			position: "主任",
			experienceStartYear: 2020,
		},
		submitLabel: "保存",
		emailEditable: false,
	},
};

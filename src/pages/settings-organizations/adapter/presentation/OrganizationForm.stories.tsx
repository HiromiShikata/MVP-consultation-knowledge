import type { Meta, StoryObj } from "@storybook/react-vite";
import OrganizationForm from "./OrganizationForm";

const meta: Meta<typeof OrganizationForm> = {
	title: "SettingsOrganizations/OrganizationForm",
	component: OrganizationForm,
	args: {
		initialName: "",
		initialParentId: null,
		parentOptions: [
			{ id: "o1", name: "本社" },
			{ id: "o3", name: "東支店" },
		],
		busy: false,
		errorMessage: null,
		submitLabel: "登録",
		onSubmit: () => undefined,
	},
};

export default meta;

export const New: StoryObj<typeof OrganizationForm> = {};

export const Edit: StoryObj<typeof OrganizationForm> = {
	args: { initialName: "相談部", initialParentId: "o1", submitLabel: "保存" },
};

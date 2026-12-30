import type { Meta, StoryObj } from "@storybook/react-vite";
import RoleForm from "./RoleForm";

const meta: Meta<typeof RoleForm> = {
	title: "SettingsRoles/RoleForm",
	component: RoleForm,
	args: {
		initial: null,
		organizations: [
			{ id: "o1", name: "本社" },
			{ id: "o2", name: "相談部" },
		],
		readOnly: false,
		busy: false,
		errorMessage: null,
		submitLabel: "登録",
		onSubmit: () => undefined,
	},
};

export default meta;

export const New: StoryObj<typeof RoleForm> = {};

export const Custom: StoryObj<typeof RoleForm> = {
	args: {
		initial: {
			name: "相談担当",
			permissions: ["recordConsultation", "askQuestion"],
			viewScope: {
				kind: "selectedOrganizations",
				organizationIds: ["o2"],
				includeChildren: false,
			},
		},
		submitLabel: "保存",
		onDelete: () => undefined,
	},
};

export const FixedOwner: StoryObj<typeof RoleForm> = {
	args: {
		initial: {
			name: "Owner",
			permissions: [
				"recordConsultation",
				"reviewConsultation",
				"askQuestion",
				"manageReferenceDocuments",
				"manageUsersAndOrganizations",
				"manageTenantSettings",
			],
			viewScope: { kind: "wholeTenant" },
		},
		readOnly: true,
	},
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import RoleListTable from "./RoleListTable";

const meta: Meta<typeof RoleListTable> = {
	title: "SettingsRoles/RoleListTable",
	component: RoleListTable,
	args: {
		tenantSlug: "sample-kintai",
		roles: [
			{
				id: "r0",
				name: "Owner",
				fixed: "owner",
				permissions: ["manageTenantSettings"],
				viewScope: { kind: "wholeTenant" },
			},
			{
				id: "r1",
				name: "相談担当",
				fixed: null,
				permissions: ["recordConsultation", "askQuestion"],
				viewScope: { kind: "belongingOrganization" },
			},
		],
	},
};

export default meta;

export const Default: StoryObj<typeof RoleListTable> = {};

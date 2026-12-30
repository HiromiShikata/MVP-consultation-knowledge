import type { Meta, StoryObj } from "@storybook/react-vite";
import OrganizationListTable from "./OrganizationListTable";

const meta: Meta<typeof OrganizationListTable> = {
	title: "SettingsOrganizations/OrganizationListTable",
	component: OrganizationListTable,
	args: {
		tenantSlug: "sample-kintai",
		rows: [
			{ id: "o1", name: "本社", parentId: null, memberCount: 3, depth: 0 },
			{ id: "o2", name: "相談部", parentId: "o1", memberCount: 2, depth: 1 },
			{ id: "o3", name: "東支店", parentId: null, memberCount: 2, depth: 0 },
		],
	},
};

export default meta;

export const Default: StoryObj<typeof OrganizationListTable> = {};

import type { Meta, StoryObj } from "@storybook/react-vite";
import UserListTable from "./UserListTable";

const meta: Meta<typeof UserListTable> = {
	title: "SettingsUsers/UserListTable",
	component: UserListTable,
	args: {
		tenantSlug: "sample-kintai",
		rows: [
			{
				id: "u1",
				name: "山田 花子",
				email: "hanako@example.com",
				organizationName: "本社",
				roleNames: ["相談担当"],
				status: "active",
				lastUsedLabel: "1/27 09:14",
			},
			{
				id: "u2",
				name: "佐藤 次郎",
				email: "jiro@example.com",
				organizationName: "東支店",
				roleNames: ["確認担当"],
				status: "suspended",
				lastUsedLabel: "1/24 18:32",
			},
		],
	},
};

export default meta;

export const Default: StoryObj<typeof UserListTable> = {};

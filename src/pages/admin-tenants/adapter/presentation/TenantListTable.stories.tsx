import type { Meta, StoryObj } from "@storybook/react-vite";
import TenantListTable from "./TenantListTable";

const meta: Meta<typeof TenantListTable> = {
	title: "AdminTenants/TenantListTable",
	component: TenantListTable,
	args: {
		tenants: [
			{
				id: "t1",
				slug: "sample-kintai",
				companyName: "勤怠サービス（見本）",
				industry: "勤怠クラウドサービス",
				retentionDays: 1095,
				status: "active",
			},
			{
				id: "t2",
				slug: "example-stopped",
				companyName: "例示商会",
				industry: "その他",
				retentionDays: 365,
				status: "stopped",
			},
		],
	},
};

export default meta;

export const Default: StoryObj<typeof TenantListTable> = {};

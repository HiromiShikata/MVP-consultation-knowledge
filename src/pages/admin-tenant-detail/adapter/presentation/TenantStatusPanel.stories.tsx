import type { Meta, StoryObj } from "@storybook/react-vite";
import TenantStatusPanel from "./TenantStatusPanel";

const meta: Meta<typeof TenantStatusPanel> = {
	title: "AdminTenantDetail/TenantStatusPanel",
	component: TenantStatusPanel,
	args: {
		tenant: {
			id: "t1",
			slug: "sample-kintai",
			companyName: "勤怠サービス（見本）",
			industry: "勤怠クラウドサービス",
			retentionDays: 1095,
			status: "active",
		},
		usage: {
			createdAtIso: "2027-01-04T00:00:00.000Z",
			organizationCount: 5,
			userCount: 8,
			consultationCount: 12,
		},
		busy: false,
		onChangeStatus: () => undefined,
	},
};

export default meta;

export const Active: StoryObj<typeof TenantStatusPanel> = {};

export const Stopped: StoryObj<typeof TenantStatusPanel> = {
	args: {
		tenant: {
			id: "t1",
			slug: "sample-kintai",
			companyName: "勤怠サービス（見本）",
			industry: "勤怠クラウドサービス",
			retentionDays: 1095,
			status: "stopped",
		},
	},
};

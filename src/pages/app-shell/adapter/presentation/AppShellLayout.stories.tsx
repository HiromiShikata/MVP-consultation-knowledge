import type { Meta, StoryObj } from "@storybook/react-vite";
import AppShellLayout from "./AppShellLayout";

const meta = {
	component: AppShellLayout,
	args: {
		children: <h1>相談</h1>,
		productName: "相談ナレッジ",
		tenantName: "勤怠サービス（見本）",
		userName: "山田 花子",
		navigationItems: [
			{ key: "home", label: "ホーム", href: "/t/sample-kintai/home" },
			{
				key: "consultations",
				label: "相談",
				href: "/t/sample-kintai/consultations",
			},
			{
				key: "settings",
				label: "設定",
				href: "/t/sample-kintai/settings/general",
			},
		],
		currentKey: "consultations",
		onLogout: async () => undefined,
	},
} satisfies Meta<typeof AppShellLayout>;

export default meta;

export const Default: StoryObj<typeof meta> = {};

import type { Meta, StoryObj } from "@storybook/react-vite";
import HeaderBar from "./HeaderBar";

const meta = {
	component: HeaderBar,
	args: {
		productName: "相談ナレッジ",
		tenantName: "勤怠サービス（見本）",
		userName: "山田 花子",
		navigationOpen: false,
		onMenu: () => undefined,
		onLogout: async () => undefined,
	},
} satisfies Meta<typeof HeaderBar>;

export default meta;

export const Default: StoryObj<typeof meta> = {};

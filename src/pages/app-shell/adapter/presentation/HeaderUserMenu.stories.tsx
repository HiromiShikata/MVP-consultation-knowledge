import type { Meta, StoryObj } from "@storybook/react-vite";
import HeaderUserMenu from "./HeaderUserMenu";

const meta = {
	component: HeaderUserMenu,
	args: {
		userName: "山田 花子",
		onLogout: async () => undefined,
	},
} satisfies Meta<typeof HeaderUserMenu>;

export default meta;

export const Default: StoryObj<typeof meta> = {};

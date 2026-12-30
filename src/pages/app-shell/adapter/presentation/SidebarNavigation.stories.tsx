import type { Meta, StoryObj } from "@storybook/react-vite";
import SidebarNavigation from "./SidebarNavigation";

const meta = {
	component: SidebarNavigation,
	args: {
		items: [
			{ key: "home", label: "ホーム", href: "/t/sample-kintai/home" },
			{
				key: "consultations",
				label: "相談",
				href: "/t/sample-kintai/consultations",
			},
			{ key: "questions", label: "質問", href: "/t/sample-kintai/questions" },
			{
				key: "referenceDocuments",
				label: "資料",
				href: "/t/sample-kintai/reference-documents",
			},
			{
				key: "settings",
				label: "設定",
				href: "/t/sample-kintai/settings/general",
			},
		],
		currentKey: "questions",
	},
} satisfies Meta<typeof SidebarNavigation>;

export default meta;

export const Default: StoryObj<typeof meta> = {};

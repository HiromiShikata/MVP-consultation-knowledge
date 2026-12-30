import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsentNoticeItems from "./ConsentNoticeItems";

const meta: Meta<typeof ConsentNoticeItems> = {
	title: "ConsultationConsent/ConsentNoticeItems",
	component: ConsentNoticeItems,
	args: {
		items: [
			{ label: "記録するもの", value: "画面・室内の音声" },
			{ label: "使い道", value: "文字起こし・要点" },
			{ label: "見る人", value: "担当・確認者・社員" },
			{ label: "保存期間", value: "相談記録 3年間" },
			{ label: "取り消し", value: "担当者へお申し出" },
		],
	},
};

export default meta;
type Story = StoryObj<typeof ConsentNoticeItems>;

export const Default: Story = {};

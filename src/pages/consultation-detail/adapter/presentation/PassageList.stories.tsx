import type { Meta, StoryObj } from "@storybook/react-vite";
import PassageList from "./PassageList";

const passages = [
	{
		id: "p1",
		sequence: 1,
		startMs: 18_000,
		endMs: 35_000,
		timeLabel: "0:18",
		speaker: { kind: "staff" as const, id: "u-aoki", name: "青木" },
		addressee: { id: "u-aoki", name: "青木" },
		maskedText: "勤怠設定は白を基調にした案をご用意しました。",
		text: "勤怠設定は白を基調にした案をご用意しました。",
		expertNote: null,
	},
	{
		id: "p2",
		sequence: 2,
		startMs: 35_000,
		endMs: 49_000,
		timeLabel: "0:35",
		speaker: { kind: "participant" as const, id: "pt-1", name: "担当A" },
		maskedText: "この花の色は少し変えられますか。",
		text: "この花の色は少し変えられますか。",
		expertNote: "色味は要確認",
	},
	{
		id: "p3",
		sequence: 3,
		startMs: 49_000,
		endMs: 60_000,
		timeLabel: "0:49",
		speaker: null,
		maskedText: "■■さんにご相談ください。",
		text: "北川さんにご相談ください。",
		expertNote: null,
	},
];

const meta: Meta<typeof PassageList> = {
	title: "ConsultationDetail/PassageList",
	component: PassageList,
	args: {
		passages,
		canReview: true,
		participants: [{ id: "pt-1", displayName: "担当A" }],
		staff: [{ id: "u-aoki", name: "青木" }],
		selectedPassageId: "p2",
		busy: false,
		onSelectPassage: () => undefined,
		onChangeSpeaker: () => undefined,
		onChangeAddressee: () => undefined,
		onSaveNote: () => undefined,
		textEditable: true,
		onSaveText: async () => true,
		onSelectRange: () => undefined,
	},
};

export default meta;

export const Reviewer: StoryObj<typeof PassageList> = {};
export const RecorderMaskedOnly: StoryObj<typeof PassageList> = {
	args: { canReview: false },
};
export const Empty: StoryObj<typeof PassageList> = {
	args: { passages: [] },
};

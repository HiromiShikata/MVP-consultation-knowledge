import type { Meta, StoryObj } from "@storybook/react-vite";
import MaskPanel from "./MaskPanel";

const masks = [
	{
		id: "m1",
		passageId: "p3",
		startChar: 0,
		endChar: 2,
		kind: "personName" as const,
		source: "ai" as const,
		decision: "proposed" as const,
		span: "北川",
	},
	{
		id: "m2",
		passageId: "p1",
		startChar: 4,
		endChar: 6,
		kind: "phone" as const,
		source: "ai" as const,
		decision: "accepted" as const,
		span: "電話",
	},
	{
		id: "m3",
		passageId: "p2",
		startChar: 2,
		endChar: 4,
		kind: "address" as const,
		source: "manual" as const,
		decision: "rejected" as const,
		span: "住所",
	},
];

const meta: Meta<typeof MaskPanel> = {
	title: "ConsultationDetail/MaskPanel",
	component: MaskPanel,
	args: {
		masks,
		pendingRange: null,
		busy: false,
		onDecide: () => undefined,
		onAddPending: () => undefined,
		onCancelPending: () => undefined,
	},
};

export default meta;

export const Default: StoryObj<typeof MaskPanel> = {};
export const WithPendingRange: StoryObj<typeof MaskPanel> = {
	args: {
		pendingRange: { passageId: "p2", startChar: 0, endChar: 3, span: "担当A" },
	},
};

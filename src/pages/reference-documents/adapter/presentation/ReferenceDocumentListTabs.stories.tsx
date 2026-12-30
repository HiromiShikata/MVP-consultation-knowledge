import type { Meta, StoryObj } from "@storybook/react-vite";
import ReferenceDocumentListTabs from "./ReferenceDocumentListTabs";

const meta: Meta<typeof ReferenceDocumentListTabs> = {
	title: "ReferenceDocuments/ReferenceDocumentListTabs",
	component: ReferenceDocumentListTabs,
	args: {
		selected: "all",
		items: [
			{
				tab: "all",
				label: "すべて",
				count: 6,
				href: "/t/sample-kintai/reference-documents",
			},
			{
				tab: "valid",
				label: "有効",
				count: 5,
				href: "/t/sample-kintai/reference-documents?tab=valid",
			},
			{
				tab: "pendingUpdate",
				label: "更新待ち",
				count: 1,
				href: "/t/sample-kintai/reference-documents?tab=pendingUpdate",
			},
		],
	},
};

export default meta;

export const All: StoryObj<typeof ReferenceDocumentListTabs> = {};

export const PendingUpdateSelected: StoryObj<typeof ReferenceDocumentListTabs> =
	{
		args: { selected: "pendingUpdate" },
	};

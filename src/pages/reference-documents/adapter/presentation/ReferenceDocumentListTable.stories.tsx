import type { Meta, StoryObj } from "@storybook/react-vite";
import ReferenceDocumentListTable from "./ReferenceDocumentListTable";

const meta: Meta<typeof ReferenceDocumentListTable> = {
	title: "ReferenceDocuments/ReferenceDocumentListTable",
	component: ReferenceDocumentListTable,
	args: {
		tenantSlug: "sample-kintai",
		items: [
			{
				id: "rd-1",
				name: "勤怠クラウド料金案内",
				kind: "estimate",
				organization: { id: "org-head", name: "本社" },
				sharedToChildOrganizations: true,
				status: "valid",
				updatedAt: "2027-01-24T01:00:00.000Z",
			},
			{
				id: "rd-2",
				name: "製品カタログ",
				kind: "catalog",
				organization: { id: "org-head", name: "本社" },
				sharedToChildOrganizations: false,
				status: "pendingUpdate",
				updatedAt: "2027-01-12T01:00:00.000Z",
			},
		],
	},
};

export default meta;

export const Default: StoryObj<typeof ReferenceDocumentListTable> = {};

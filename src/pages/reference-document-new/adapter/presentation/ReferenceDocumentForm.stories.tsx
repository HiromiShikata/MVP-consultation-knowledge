import type { Meta, StoryObj } from "@storybook/react-vite";
import ReferenceDocumentForm from "./ReferenceDocumentForm";

const meta: Meta<typeof ReferenceDocumentForm> = {
	title: "ReferenceDocuments/ReferenceDocumentForm",
	component: ReferenceDocumentForm,
	args: {
		organizations: [
			{ id: "org-head", name: "本社" },
			{ id: "org-sales", name: "相談部" },
		],
		values: {
			fileName: null,
			name: "",
			kind: "estimate",
			organizationId: "",
			sharedToChildOrganizations: false,
		},
		errors: {},
		busy: false,
		onChange: () => undefined,
		onFileSelected: () => undefined,
		onSubmit: () => undefined,
		onCancel: () => undefined,
	},
};

export default meta;

export const Empty: StoryObj<typeof ReferenceDocumentForm> = {};

export const Filled: StoryObj<typeof ReferenceDocumentForm> = {
	args: {
		values: {
			fileName: "CSV取り込み手順.txt",
			name: "CSV取り込み手順",
			kind: "procedure",
			organizationId: "org-head",
			sharedToChildOrganizations: true,
		},
	},
};

export const WithFormatError: StoryObj<typeof ReferenceDocumentForm> = {
	args: {
		errors: { file: "この形相談には対応していません（.txt、.md、.pdf）" },
	},
};

export const Saving: StoryObj<typeof ReferenceDocumentForm> = {
	args: { busy: true },
};

export const MetadataRecorded: StoryObj<typeof ReferenceDocumentForm> = {
	args: {
		values: {
			fileName: "policy.txt",
			name: "経費の案内",
			kind: "internalPolicy",
			organizationId: "org-head",
			sharedToChildOrganizations: false,
			version: "第2版",
			issuingDepartment: "総務部",
			lastUpdatedAt: "2026-12-01",
			url: "https://example.org/policy",
		},
	},
};

export const MetadataMissing: StoryObj<typeof ReferenceDocumentForm> = {
	args: {
		values: {
			fileName: null,
			name: "",
			kind: "other",
			organizationId: "",
			sharedToChildOrganizations: false,
			version: "",
			issuingDepartment: "",
			lastUpdatedAt: "",
			url: "",
		},
	},
};

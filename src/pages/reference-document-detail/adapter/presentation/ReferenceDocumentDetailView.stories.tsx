import type { Meta, StoryObj } from "@storybook/react-vite";
import ReferenceDocumentDetailView from "./ReferenceDocumentDetailView";

const paragraphs = Array.from({ length: 3 }, (_, index) => ({
	id: `rdp-${index + 1}`,
	sequence: index + 1,
	text: `架空の段落 ${index + 1} です。受付は架空の窓口で行い、料金は別表に記載します。`,
}));

const meta: Meta<typeof ReferenceDocumentDetailView> = {
	title: "ReferenceDocuments/ReferenceDocumentDetailView",
	component: ReferenceDocumentDetailView,
	args: {
		name: "勤怠クラウド料金案内",
		kind: "estimate",
		organizationName: "本社",
		sharedToChildOrganizations: true,
		status: "valid",
		passages: { items: paragraphs, total: 3, limit: 20, offset: 0 },
		highlightedSequence: null,
		previousHref: null,
		nextHref: null,
		listHref: "/t/sample-kintai/reference-documents",
	},
};

export default meta;

export const Default: StoryObj<typeof ReferenceDocumentDetailView> = {};

export const HighlightedPassage: StoryObj<typeof ReferenceDocumentDetailView> =
	{
		args: { highlightedSequence: 2 },
	};

export const PagedWithNeighbours: StoryObj<typeof ReferenceDocumentDetailView> =
	{
		args: {
			passages: {
				items: paragraphs.map((passage) => ({
					...passage,
					sequence: passage.sequence + 20,
					id: `${passage.id}-p2`,
				})),
				total: 45,
				limit: 20,
				offset: 20,
			},
			highlightedSequence: 22,
			previousHref: "/t/sample-kintai/reference-documents/rd-1?offset=0",
			nextHref: "/t/sample-kintai/reference-documents/rd-1?offset=40",
		},
	};

export const NoPassages: StoryObj<typeof ReferenceDocumentDetailView> = {
	args: {
		passages: { items: [], total: 0, limit: 20, offset: 0 },
	},
};

export const ProvenanceRecorded: StoryObj<typeof ReferenceDocumentDetailView> =
	{
		args: {
			name: "経費の案内",
			version: "第2版",
			issuingDepartment: "総務部",
			lastUpdatedAt: "2026-12-01",
			url: "https://example.org/policy",
			passages: {
				items: [
					{
						id: "p1",
						sequence: 1,
						heading: "申請",
						text: "手続きを確認します。",
					},
				],
				total: 1,
				limit: 20,
				offset: 0,
			},
		},
	};

export const ProvenanceMissing: StoryObj<typeof ReferenceDocumentDetailView> = {
	args: {
		name: "経費の案内",
		version: null,
		issuingDepartment: null,
		lastUpdatedAt: null,
		url: null,
		passages: {
			items: [
				{ id: "p1", sequence: 1, heading: null, text: "手続きを確認します。" },
			],
			total: 1,
			limit: 20,
			offset: 0,
		},
	},
};

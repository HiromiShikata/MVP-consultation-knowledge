import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ReferenceDocumentDetailView, {
	type ReferenceDocumentDetailViewProps,
} from "./ReferenceDocumentDetailView";

const baseProps: ReferenceDocumentDetailViewProps = {
	name: "勤怠クラウド料金案内",
	kind: "estimate",
	organizationName: "本社",
	sharedToChildOrganizations: true,
	status: "valid",
	passages: {
		items: [
			{ id: "p-1", sequence: 1, text: "一つ目の架空の段落です。" },
			{ id: "p-2", sequence: 2, text: "二つ目の架空の段落です。" },
		],
		total: 2,
		limit: 20,
		offset: 0,
	},
	highlightedSequence: null,
	previousHref: null,
	nextHref: null,
	listHref: "/t/sample-kintai/reference-documents",
};

describe("ReferenceDocumentDetailView", () => {
	it.each([
		{
			name: "a cited paragraph is the only one marked as current",
			highlightedSequence: 2,
			highlighted: ["2"],
		},
		{
			name: "no paragraph is marked when the cited one is not on this page",
			highlightedSequence: 9,
			highlighted: [],
		},
		{
			name: "no paragraph is marked without a citation",
			highlightedSequence: null,
			highlighted: [],
		},
	])("$name", ({ highlightedSequence, highlighted }) => {
		const { container } = render(
			<ReferenceDocumentDetailView
				{...baseProps}
				highlightedSequence={highlightedSequence}
			/>,
		);
		const current = Array.from(
			container.querySelectorAll('[aria-current="true"]'),
		).map((element) => element.id.replace("passage-", ""));
		expect(current).toEqual(highlighted);
		const marked = Array.from(
			container.querySelectorAll(".reference-passage.is-highlighted"),
		).map((element) => element.id.replace("passage-", ""));
		expect(marked).toEqual(highlighted);
	});

	it.each([
		{
			name: "a first page of a long document shows only 次へ",
			previousHref: null,
			nextHref: "/t/sample-kintai/reference-documents/rd-1?offset=20",
			labels: ["次へ"],
		},
		{
			name: "a short document shows no pager",
			previousHref: null,
			nextHref: null,
			labels: [],
		},
	])("$name", ({ previousHref, nextHref, labels }) => {
		render(
			<ReferenceDocumentDetailView
				{...baseProps}
				previousHref={previousHref}
				nextHref={nextHref}
			/>,
		);
		const pager = screen.queryByRole("navigation", { name: "段落の移動" });
		if (labels.length === 0) {
			expect(pager).toBeNull();
			return;
		}
		expect(
			within(pager as HTMLElement)
				.getAllByRole("link")
				.map((link) => link.textContent),
		).toEqual(labels);
	});

	it("shows an empty message and no list when the document has no paragraphs", () => {
		render(
			<ReferenceDocumentDetailView
				{...baseProps}
				passages={{ items: [], total: 0, limit: 20, offset: 0 }}
			/>,
		);
		expect(screen.getByText("段落はありません")).toBeInTheDocument();
		expect(screen.queryByRole("list")).toBeNull();
	});
});

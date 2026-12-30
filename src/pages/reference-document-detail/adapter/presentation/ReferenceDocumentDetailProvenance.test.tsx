import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ReferenceDocumentDetailView from "./ReferenceDocumentDetailView";

const baseProps = {
	name: "経費の案内",
	kind: "estimate" as const,
	organizationName: "本部",
	sharedToChildOrganizations: false,
	status: "valid" as const,
	highlightedSequence: null,
	previousHref: null,
	nextHref: null,
	listHref: "/reference-documents",
};

describe("reference document provenance", () => {
	it("shows metadata and headings and opens the source safely", () => {
		const props = {
			...baseProps,
			version: "第3版",
			issuingDepartment: "総務部",
			lastUpdatedAt: "2026-12-01",
			url: "https://example.com/policy",
			passages: {
				items: [
					{
						id: "p1",
						sequence: 2,
						heading: "申請の方法",
						text: "# 申請の方法\n申請してください。",
					},
				],
				total: 1,
				limit: 20,
				offset: 0,
			},
		};
		render(<ReferenceDocumentDetailView {...props} />);
		expect(screen.getByText("第3版")).toBeInTheDocument();
		expect(screen.getByText("総務部")).toBeInTheDocument();
		expect(screen.getByText("2026年12月1日")).toBeInTheDocument();
		const link = screen.getByRole("link", {
			name: "https://example.com/policy",
		});
		expect(link).toHaveAttribute("href", "https://example.com/policy");
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener noreferrer");
		const passage = screen.getByText("申請してください。").closest("li");
		expect(passage).not.toBeNull();
		expect(
			within(passage as HTMLElement).getByText("申請の方法"),
		).toBeInTheDocument();
		expect(
			within(passage as HTMLElement).queryByText("2"),
		).not.toBeInTheDocument();
	});

	it("shows missing metadata and heading as 記録なし", () => {
		const props = {
			...baseProps,
			version: null,
			issuingDepartment: null,
			lastUpdatedAt: null,
			url: null,
			passages: {
				items: [{ id: "p1", sequence: 1, heading: null, text: "案内です。" }],
				total: 1,
				limit: 20,
				offset: 0,
			},
		};
		render(<ReferenceDocumentDetailView {...props} />);
		expect(screen.getAllByText("記録なし")).toHaveLength(4);
	});
});

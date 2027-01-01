import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import EvidenceCard from "./EvidenceCard";

afterEach(cleanup);

describe("EvidenceCard trust labels", () => {
	it("shows the trust label and no-information reason when trust is absent", () => {
		render(
			<EvidenceCard
				tenantSlug="sample"
				citations={[
					{
						kind: "referenceDocumentPassage",
						referenceDocumentId: "document-1",
						name: "申請規程",
						sequence: 1,
						version: null,
						issuingDepartment: null,
						lastUpdatedAt: null,
						heading: null,
						url: null,
						quote: "申請は月末までです。",
					},
				]}
			/>,
		);

		const item = screen.getByText(/申請は月末までです/).closest("li");
		expect(item).not.toBeNull();
		expect(item).toHaveTextContent("信頼度 低");
		expect(item).toHaveTextContent("信頼度を判定する情報がありません");
	});
});

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SummaryForm from "./SummaryForm";

afterEach(cleanup);

describe("SummaryForm", () => {
	it("renders the approved next action label", () => {
		render(
			<SummaryForm
				initial={{
					desireText: "要望",
					decisionText: "判断",
					decisionReasonText: "理由",
					nextActionText: "対応",
				}}
				canEdit={false}
				busy={false}
				onSave={vi.fn()}
			/>,
		);

		expect(screen.getByText("次の対応")).toBeInTheDocument();
		expect(screen.queryByText("次にすること")).not.toBeInTheDocument();
	});
});

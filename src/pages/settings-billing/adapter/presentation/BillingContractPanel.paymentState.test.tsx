import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BillingContract } from "../../domain/BillingView";
import BillingContractPanel from "./BillingContractPanel";

const contract: BillingContract = {
	status: "paymentFailed",
	planId: "plan-standard",
	currentPeriodStartIso: "2026-12-01T00:00:00Z",
	currentPeriodEndIso: "2026-12-31T14:59:59.999Z",
	cancelRequestedAtIso: "2026-12-10T00:00:00Z",
	deletionScheduledAtIso: null,
	usage: {
		utcMonth: "2026-12",
		recordingSeconds: 0,
		recordingLimitSeconds: 108000,
		questionCount: 0,
		questionLimitCount: 100,
	},
	monthlyAmountIncludingTaxYen: 1100,
	monthlyAmountExcludingTaxYen: 30000,
};

describe("BillingContractPanel payment state", () => {
	it("shows payment overdue and the scheduled contract end together", () => {
		render(
			<BillingContractPanel
				contract={contract}
				payments={[
					{
						stripeInvoiceId: "in_failed",
						result: "failed",
						amountIncludingTaxYen: 1100,
						occurredAtIso: "2026-12-20T00:00:00Z",
					},
				]}
				dataExportHref="/settings/data-export"
				onCancel={vi.fn()}
				onWithdrawCancel={vi.fn()}
				onOpenPortal={vi.fn()}
				onStartCheckout={vi.fn()}
			/>,
		);
		expect(screen.getByText("支払いの失敗")).toBeInTheDocument();
		expect(screen.getByText("期間末で終了予定")).toBeInTheDocument();
		expect(screen.getByText("2026年12月31日")).toBeInTheDocument();
	});
});

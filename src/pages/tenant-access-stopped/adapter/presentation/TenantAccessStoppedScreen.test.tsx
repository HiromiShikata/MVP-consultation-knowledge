import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TenantAccessStoppedScreen from "./TenantAccessStoppedScreen";

describe("TenantAccessStoppedScreen", () => {
	it("paymentFailed shows the stop and opens the billing portal", () => {
		const onOpenPortal = vi.fn();
		render(
			<TenantAccessStoppedScreen
				kind="paymentFailed"
				tenantName="サンプル株式会社"
				deletionScheduledLabel={null}
				canManageContract
				dataExportHref="/settings/data-export"
				planId="plan-standard"
				onOpenPortal={onOpenPortal}
				onStartCheckout={vi.fn()}
			/>,
		);
		expect(screen.getByText("利用停止中")).toBeInTheDocument();
		expect(screen.getByText("お支払いを確認できません")).toBeInTheDocument();
		expect(screen.getByText("サンプル株式会社")).toBeInTheDocument();
		expect(screen.getByText("録音と質問")).toBeInTheDocument();
		expect(screen.getByText("停止")).toBeInTheDocument();
		expect(screen.getByText("契約終了後90日保持")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "お支払い方法を確認" }));
		expect(onOpenPortal).toHaveBeenCalledTimes(1);
	});

	it("ended shows the retention date and links to export and checkout", () => {
		const onStartCheckout = vi.fn();
		render(
			<TenantAccessStoppedScreen
				kind="ended"
				tenantName="サンプル株式会社"
				deletionScheduledLabel="2027年3月31日"
				canManageContract
				dataExportHref="/settings/data-export"
				planId="plan-standard"
				onOpenPortal={vi.fn()}
				onStartCheckout={onStartCheckout}
			/>,
		);
		expect(screen.getByText("契約期間が終了しました")).toBeInTheDocument();
		expect(screen.getByText("2027年3月31日まで")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "データをエクスポート" }),
		).toHaveAttribute("href", "/settings/data-export");
		fireEvent.click(screen.getByRole("button", { name: "再契約する" }));
		expect(onStartCheckout).toHaveBeenCalledWith("plan-standard");
	});
});

describe("TenantAccessStoppedScreen copy for each stop", () => {
	const baseProps = {
		tenantName: "サンプル株式会社",
		dataExportHref: "/settings/data-export",
		planId: "plan-standard",
	};

	it("awaitingPayment says payment is needed before use and opens checkout", () => {
		const onOpenPortal = vi.fn();
		render(
			<TenantAccessStoppedScreen
				{...baseProps}
				kind="awaitingPayment"
				deletionScheduledLabel={null}
				canManageContract
				onOpenPortal={onOpenPortal}
			/>,
		);
		expect(screen.getByText("お支払い前")).toBeInTheDocument();
		expect(screen.getByText("お支払いが必要です")).toBeInTheDocument();
		expect(
			screen.getByText("お支払いが完了すると、録音と質問を利用できます。"),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "お支払いに進む" }));
		expect(onOpenPortal).toHaveBeenCalledTimes(1);
	});

	it("paymentFailed says the card payment is incomplete and resumes after the card is updated", () => {
		render(
			<TenantAccessStoppedScreen
				{...baseProps}
				kind="paymentFailed"
				deletionScheduledLabel={null}
				canManageContract
				onOpenPortal={vi.fn()}
			/>,
		);
		expect(
			screen.getByText(
				"カードの支払いが完了していません。カードを更新して支払うと、利用を再開します。",
			),
		).toBeInTheDocument();
		expect(
			screen.queryByText("お支払いが完了すると、録音と質問を利用できます。"),
		).not.toBeInTheDocument();
	});

	it("tells a user without manageContract to ask the contract manager, in the paymentFailed state", () => {
		render(
			<TenantAccessStoppedScreen
				{...baseProps}
				kind="paymentFailed"
				deletionScheduledLabel={null}
				canManageContract={false}
				onOpenPortal={vi.fn()}
			/>,
		);
		expect(
			screen.getByText("契約の管理者に確認してください。"),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "お支払い方法を確認" }),
		).not.toBeInTheDocument();
	});

	it("ended says the data can be exported until the date", () => {
		render(
			<TenantAccessStoppedScreen
				{...baseProps}
				kind="ended"
				deletionScheduledLabel="2027年3月31日"
				canManageContract={false}
			/>,
		);
		expect(
			screen.getByText("データは2027年3月31日までエクスポートできます。"),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "データをエクスポート" }),
		).toHaveAttribute("href", "/settings/data-export");
	});

	it("ended without a deletion date says an export deadline exists", () => {
		render(
			<TenantAccessStoppedScreen
				{...baseProps}
				kind="ended"
				deletionScheduledLabel={null}
				canManageContract
			/>,
		);
		expect(
			screen.getByText("データをエクスポートできる期限があります。"),
		).toBeInTheDocument();
	});
});

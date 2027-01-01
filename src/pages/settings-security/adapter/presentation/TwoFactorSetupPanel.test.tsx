import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TwoFactorSetupPanel from "./TwoFactorSetupPanel";

describe("TwoFactorSetupPanel", () => {
	it("shows the manual key and submits the typed six-digit code", () => {
		const onEnable = vi.fn();
		render(
			<TwoFactorSetupPanel
				qrCodeDataUrl={null}
				secret="ABCDEFGHIJKLMNOP"
				errorMessage={null}
				onEnable={onEnable}
			/>,
		);
		expect(screen.getByText("ABCDEFGHIJKLMNOP")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("認証コード"), {
			target: { value: "123456" },
		});
		fireEvent.click(screen.getByRole("button", { name: "有効にする" }));
		expect(onEnable).toHaveBeenCalledWith("123456");
	});

	it("does not submit a code that is not six digits and says so next to the field", () => {
		const onEnable = vi.fn();
		render(
			<TwoFactorSetupPanel
				qrCodeDataUrl={null}
				secret={null}
				errorMessage={null}
				onEnable={onEnable}
			/>,
		);
		fireEvent.change(screen.getByLabelText("認証コード"), {
			target: { value: "12345" },
		});
		fireEvent.click(screen.getByRole("button", { name: "有効にする" }));
		expect(onEnable).not.toHaveBeenCalled();
		expect(
			screen.getByText("6桁のコードを入力してください"),
		).toBeInTheDocument();
	});

	it("shows the error message when enabling fails", () => {
		render(
			<TwoFactorSetupPanel
				qrCodeDataUrl={null}
				secret={null}
				errorMessage="認証コードが正しくありません"
				onEnable={vi.fn()}
			/>,
		);
		expect(
			screen.getByText("認証コードが正しくありません"),
		).toBeInTheDocument();
	});

	it("shows the QR code next to the manual key", () => {
		render(
			<TwoFactorSetupPanel
				qrCodeDataUrl="data:image/png;base64,AAAA"
				secret="ABCDEFGHIJKLMNOP"
				errorMessage={null}
				onEnable={vi.fn()}
			/>,
		);
		expect(
			screen.getByRole("img", { name: "認証アプリで読み取る QR コード" }),
		).toHaveAttribute("src", "data:image/png;base64,AAAA");
		expect(screen.getByText("ABCDEFGHIJKLMNOP")).toBeInTheDocument();
	});
});

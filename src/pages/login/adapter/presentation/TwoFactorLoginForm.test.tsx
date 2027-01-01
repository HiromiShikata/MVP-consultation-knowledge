import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TwoFactorLoginForm from "./TwoFactorLoginForm";

afterEach(cleanup);

describe("TwoFactorLoginForm", () => {
	it("submits the entered six-digit code", () => {
		const onSubmit = vi.fn();
		render(
			<TwoFactorLoginForm
				onSubmit={onSubmit}
				errorMessage={null}
				busy={false}
			/>,
		);
		fireEvent.change(screen.getByLabelText("認証コード"), {
			target: { value: "123456" },
		});
		fireEvent.click(screen.getByRole("button", { name: "確認してログイン" }));
		expect(onSubmit).toHaveBeenCalledWith("123456");
	});

	it("switches the input to a backup code", () => {
		render(
			<TwoFactorLoginForm
				onSubmit={() => undefined}
				errorMessage={null}
				busy={false}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "予備のコードを使う" }));
		expect(
			screen.getByLabelText("認証コード").getAttribute("placeholder"),
		).toBe("予備のコード");
	});

	it("shows the error right in the form as an alert", () => {
		render(
			<TwoFactorLoginForm
				onSubmit={() => undefined}
				errorMessage="期限が切れました"
				busy={false}
			/>,
		);
		expect(screen.getByRole("alert").textContent).toBe("期限が切れました");
	});
});

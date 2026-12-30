import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LoginForm from "./LoginForm";

afterEach(cleanup);

describe("LoginForm", () => {
	it("submits the entered email and password", () => {
		const onSubmit = vi.fn();
		render(<LoginForm onSubmit={onSubmit} errorMessage={null} busy={false} />);
		fireEvent.change(screen.getByLabelText("メールアドレス"), {
			target: { value: "owner@example.com" },
		});
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "example-password" },
		});
		fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
		expect(onSubmit).toHaveBeenCalledWith({
			email: "owner@example.com",
			password: "example-password",
		});
	});

	it("shows the error message as an alert", () => {
		render(
			<LoginForm
				onSubmit={() => undefined}
				errorMessage="停止中です"
				busy={false}
			/>,
		);
		expect(screen.getByRole("alert").textContent).toBe("停止中です");
	});
});

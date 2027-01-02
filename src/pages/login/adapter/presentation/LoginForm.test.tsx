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

	it("renders no optional link or SSO form by default", () => {
		render(
			<LoginForm onSubmit={() => undefined} errorMessage={null} busy={false} />,
		);
		expect(screen.queryByText("パスワードを忘れた方")).toBeNull();
		expect(screen.queryByText("新しく申し込む")).toBeNull();
		expect(screen.queryByRole("form", { name: "SSO でログイン" })).toBeNull();
	});
});

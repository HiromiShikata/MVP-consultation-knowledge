import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AccountForm from "./AccountForm";

afterEach(cleanup);

const base = {
	name: "山田 花子",
	email: "hanako@example.com",
	tenantName: "勤怠サービス（見本）",
	errorMessage: null,
	busy: false,
};

describe("AccountForm", () => {
	it("sends only name and email when no new password is typed", () => {
		const onSubmit = vi.fn();
		render(<AccountForm {...base} onSubmit={onSubmit} />);
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		expect(onSubmit).toHaveBeenCalledWith({
			name: "山田 花子",
			email: "hanako@example.com",
		});
	});

	it("sends the current and new password together when a new password is typed", () => {
		const onSubmit = vi.fn();
		render(<AccountForm {...base} onSubmit={onSubmit} />);
		fireEvent.change(screen.getByLabelText("現在のパスワード"), {
			target: { value: "current-example" },
		});
		fireEvent.change(screen.getByLabelText("新しいパスワード（8 文字以上）"), {
			target: { value: "new-example-1" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		expect(onSubmit).toHaveBeenCalledWith({
			name: "山田 花子",
			email: "hanako@example.com",
			currentPassword: "current-example",
			password: "new-example-1",
		});
	});
});

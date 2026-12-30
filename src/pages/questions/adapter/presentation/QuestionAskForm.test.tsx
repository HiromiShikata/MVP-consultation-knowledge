import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import QuestionAskForm from "./QuestionAskForm";

afterEach(cleanup);

describe("QuestionAskForm", () => {
	it("does not submit an empty or blank question", () => {
		const onSubmit = vi.fn();
		render(
			<QuestionAskForm busy={false} errorMessage={null} onSubmit={onSubmit} />,
		);
		const button = screen.getByRole("button", { name: "質問する" });
		expect((button as HTMLButtonElement).disabled).toBe(true);
		fireEvent.change(screen.getByPlaceholderText("相談ナレッジに質問する"), {
			target: { value: "   " },
		});
		expect((button as HTMLButtonElement).disabled).toBe(true);
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("submits the typed text once", () => {
		const onSubmit = vi.fn();
		render(
			<QuestionAskForm busy={false} errorMessage={null} onSubmit={onSubmit} />,
		);
		fireEvent.change(screen.getByPlaceholderText("相談ナレッジに質問する"), {
			target: { value: "取込順は？" },
		});
		fireEvent.click(screen.getByRole("button", { name: "質問する" }));
		expect(onSubmit).toHaveBeenCalledExactlyOnceWith("取込順は？");
	});

	it("disables the input while sending and shows the failure", () => {
		render(
			<QuestionAskForm
				busy={true}
				errorMessage="サーバーエラー（503）"
				onSubmit={() => {}}
			/>,
		);
		expect(
			(
				screen.getByPlaceholderText(
					"相談ナレッジに質問する",
				) as HTMLInputElement
			).disabled,
		).toBe(true);
		expect(screen.getByRole("alert").textContent).toBe("サーバーエラー（503）");
	});
});

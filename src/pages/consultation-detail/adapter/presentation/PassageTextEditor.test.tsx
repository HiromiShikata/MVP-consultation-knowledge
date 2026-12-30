import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PassageList from "./PassageList";

function renderList(
	options: {
		canReview?: boolean;
		readOnly?: boolean;
		textEditable?: boolean;
		onSaveText?: (passageId: string, text: string) => Promise<boolean>;
	} = {},
) {
	const onSaveText = options.onSaveText ?? vi.fn(async () => true);
	render(
		<PassageList
			passages={[
				{
					id: "passage-1",
					sequence: 1,
					startMs: 0,
					endMs: 1000,
					timeLabel: "0:00",
					speaker: null,
					maskedText: "元の発言",
					text: "元の発言",
					expertNote: null,
				},
			]}
			canReview={options.canReview ?? true}
			readOnly={options.readOnly}
			participants={[]}
			staff={[]}
			selectedPassageId="passage-1"
			busy={false}
			onSelectPassage={() => undefined}
			onChangeSpeaker={() => undefined}
			onChangeAddressee={() => undefined}
			onSaveNote={() => undefined}
			textEditable={options.textEditable ?? true}
			onSaveText={onSaveText}
			onSelectRange={() => undefined}
		/>,
	);
	return { onSaveText };
}

describe("PassageList text correction", () => {
	it("opens the selected passage text and saves the corrected text", async () => {
		const { onSaveText } = renderList();
		fireEvent.click(screen.getByRole("button", { name: "文字を直す" }));
		const input = screen.getByRole("textbox", { name: "発言の文字" });
		expect(input).toHaveValue("元の発言");
		fireEvent.change(input, { target: { value: "直した発言" } });
		fireEvent.click(screen.getByRole("button", { name: "保存する" }));
		await waitFor(() =>
			expect(onSaveText).toHaveBeenCalledWith("passage-1", "直した発言"),
		);
		await waitFor(() =>
			expect(screen.queryByRole("textbox", { name: "発言の文字" })).toBeNull(),
		);
	});

	it("offers no text correction while the consultation is not awaiting review", () => {
		renderList({ textEditable: false });
		expect(screen.queryByRole("button", { name: "文字を直す" })).toBeNull();
	});

	it("keeps the typed text after a failed save", async () => {
		renderList({ onSaveText: async () => false });
		fireEvent.click(screen.getByRole("button", { name: "文字を直す" }));
		const input = screen.getByRole("textbox", { name: "発言の文字" });
		fireEvent.change(input, { target: { value: "保存に失敗した文字" } });
		fireEvent.click(screen.getByRole("button", { name: "保存する" }));
		await waitFor(() => expect(input).toHaveValue("保存に失敗した文字"));
		expect(input).toBeInTheDocument();
	});

	it.each([
		{ name: "without review permission", canReview: false, readOnly: false },
		{ name: "after confirmation", canReview: true, readOnly: true },
	])("hides correction controls $name", ({ canReview, readOnly }) => {
		renderList({ canReview, readOnly });
		expect(screen.queryByRole("button", { name: "文字を直す" })).toBeNull();
	});

	it("limits the editor to 1000 characters", () => {
		renderList();
		fireEvent.click(screen.getByRole("button", { name: "文字を直す" }));
		expect(screen.getByRole("textbox", { name: "発言の文字" })).toHaveAttribute(
			"maxLength",
			"1000",
		);
	});
});

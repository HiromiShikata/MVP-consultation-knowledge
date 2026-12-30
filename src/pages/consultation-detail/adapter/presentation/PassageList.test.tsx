import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PassageList from "./PassageList";

const text = "勤怠設定は白を基調にした案をご用意しました。";

function renderList({
	readOnly,
	canReview = true,
	addressee = null,
}: {
	readOnly: boolean;
	canReview?: boolean;
	addressee?: { id: string; name: string } | null;
}) {
	const onSelectPassage = vi.fn();
	const onSelectRange = vi.fn();
	const onChangeAddressee = vi.fn();
	render(
		<PassageList
			passages={[
				{
					id: "p1",
					sequence: 1,
					startMs: 18_000,
					endMs: 35_000,
					timeLabel: "0:18",
					speaker: { kind: "staff", id: "u-aoki", name: "青木" },
					addressee,
					maskedText: text,
					text,
					expertNote: null,
				},
			]}
			canReview={canReview}
			readOnly={readOnly}
			participants={[{ id: "customer", displayName: "相談者" }]}
			staff={[
				{ id: "u-aoki", name: "青木" },
				{ id: "u-osawa", name: "大沢" },
			]}
			selectedPassageId={null}
			busy={false}
			onSelectPassage={onSelectPassage}
			onChangeSpeaker={vi.fn()}
			onChangeAddressee={onChangeAddressee}
			textEditable={false}
			onSaveText={vi.fn()}
			onSaveNote={vi.fn()}
			onSelectRange={onSelectRange}
		/>,
	);
	return { onSelectPassage, onSelectRange, onChangeAddressee };
}

function selectCharacters(startChar: number, endChar: number) {
	const node = screen.getByText(text).firstChild;
	if (node === null) throw new Error("passage text is missing");
	const range = document.createRange();
	range.setStart(node, startChar);
	range.setEnd(node, endChar);
	const selection = window.getSelection();
	selection?.removeAllRanges();
	selection?.addRange(range);
}

describe("PassageList utterance text", () => {
	afterEach(() => {
		window.getSelection()?.removeAllRanges();
		cleanup();
	});

	it.each([
		{ name: "while it can be edited", readOnly: false },
		{ name: "when it is read only", readOnly: true },
	])("selects the utterance on a click $name", ({ readOnly }) => {
		const { onSelectPassage, onSelectRange } = renderList({ readOnly });
		fireEvent.mouseUp(screen.getByText(text));
		expect(onSelectPassage).toHaveBeenCalledExactlyOnceWith("p1");
		expect(onSelectRange).not.toHaveBeenCalled();
	});

	it("reports the dragged characters without moving to the utterance", () => {
		const { onSelectPassage, onSelectRange } = renderList({ readOnly: false });
		selectCharacters(0, 2);
		fireEvent.mouseUp(screen.getByText(text));
		expect(onSelectRange).toHaveBeenCalledExactlyOnceWith("p1", 0, 2);
		expect(onSelectPassage).not.toHaveBeenCalled();
	});

	it("leaves a dragged selection alone when it is read only", () => {
		const { onSelectPassage, onSelectRange } = renderList({ readOnly: true });
		selectCharacters(0, 2);
		fireEvent.mouseUp(screen.getByText(text));
		expect(onSelectRange).not.toHaveBeenCalled();
		expect(onSelectPassage).not.toHaveBeenCalled();
	});
});

describe("PassageList addressee", () => {
	afterEach(cleanup);

	it("lets a reviewer assign and clear an addressee", () => {
		const { onChangeAddressee } = renderList({ readOnly: false });
		const select = screen.getByRole("combobox", { name: "宛先" });
		expect(select).toHaveValue("");
		expect(
			screen.getByRole("option", { name: "記録なし" }),
		).toBeInTheDocument();
		fireEvent.change(select, { target: { value: "u-osawa" } });
		expect(onChangeAddressee).toHaveBeenLastCalledWith("p1", "u-osawa");
		cleanup();
		const clearing = renderList({
			readOnly: false,
			addressee: { id: "u-osawa", name: "大沢" },
		});
		fireEvent.change(screen.getByRole("combobox", { name: "宛先" }), {
			target: { value: "" },
		});
		expect(clearing.onChangeAddressee).toHaveBeenLastCalledWith("p1", "");
	});

	it("lets a reviewer select a consultation participant", () => {
		const { onChangeAddressee } = renderList({ readOnly: false });
		fireEvent.change(screen.getByRole("combobox", { name: "宛先" }), {
			target: { value: "participant:customer" },
		});
		expect(onChangeAddressee).toHaveBeenLastCalledWith(
			"p1",
			"participant:customer",
		);
	});

	it.each([
		{ name: "a non-reviewer", canReview: false, readOnly: false },
		{ name: "a reviewer after confirmation", canReview: true, readOnly: true },
	])(
		"shows the assigned addressee without editing for $name",
		({ canReview, readOnly }) => {
			renderList({
				canReview,
				readOnly,
				addressee: { id: "u-osawa", name: "大沢" },
			});
			expect(
				screen.queryByRole("combobox", { name: "宛先" }),
			).not.toBeInTheDocument();
			expect(screen.getByText("大沢")).toBeInTheDocument();
		},
	);

	it("shows 記録なし when no addressee is recorded", () => {
		renderList({ canReview: false, readOnly: false });
		expect(
			screen.queryByRole("combobox", { name: "宛先" }),
		).not.toBeInTheDocument();
		expect(screen.getByText("記録なし")).toBeInTheDocument();
	});
});

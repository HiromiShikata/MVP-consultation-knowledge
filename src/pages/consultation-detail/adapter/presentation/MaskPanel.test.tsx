import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MaskPanel from "./MaskPanel";

const baseMask = {
	passageId: "p1",
	startChar: 0,
	endChar: 2,
	kind: "personName" as const,
	span: "北川",
};

describe("MaskPanel decision buttons", () => {
	afterEach(() => cleanup());
	const cases: {
		name: string;
		mask: {
			source: "ai" | "manual";
			decision: "proposed" | "accepted" | "rejected";
		};
		buttons: string[];
	}[] = [
		{
			name: "an AI candidate offers accept and reject",
			mask: { source: "ai", decision: "proposed" },
			buttons: ["採用", "却下"],
		},
		{
			name: "an accepted mask offers reject only",
			mask: { source: "ai", decision: "accepted" },
			buttons: ["却下"],
		},
		{
			name: "a rejected mask offers accept",
			mask: { source: "ai", decision: "rejected" },
			buttons: ["採用"],
		},
	];
	it.each(cases)("$name", ({ mask, buttons }) => {
		render(
			<MaskPanel
				masks={[{ ...baseMask, id: "m1", ...mask }]}
				pendingRange={null}
				busy={false}
				onDecide={() => undefined}
				onAddPending={() => undefined}
				onCancelPending={() => undefined}
			/>,
		);
		const labels = screen
			.getAllByRole("button")
			.map((button) => button.textContent);
		expect(labels).toEqual(buttons);
	});

	it("reports the chosen decision for the mask", () => {
		const onDecide = vi.fn();
		render(
			<MaskPanel
				masks={[{ ...baseMask, id: "m1", source: "ai", decision: "proposed" }]}
				pendingRange={null}
				busy={false}
				onDecide={onDecide}
				onAddPending={() => undefined}
				onCancelPending={() => undefined}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "採用" }));
		expect(onDecide).toHaveBeenCalledWith("m1", "accepted");
	});
});

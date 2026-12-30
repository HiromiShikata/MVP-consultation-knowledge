import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConsentStartBar from "./ConsentStartBar";

afterEach(cleanup);

describe("ConsentStartBar", () => {
	it.each([
		{
			name: "enables start only when every participant granted",
			canStart: true,
			enabled: true,
		},
		{
			name: "keeps start disabled while a participant is pending",
			canStart: false,
			enabled: false,
		},
	])("$name", ({ canStart, enabled }) => {
		const onStart = vi.fn();
		render(
			<ConsentStartBar
				granted={1}
				total={1}
				canStart={canStart}
				hasDeclined={false}
				onStart={onStart}
			/>,
		);
		const button = screen.getByRole("button", { name: "記録を始める" });
		expect(button.hasAttribute("disabled")).toBe(!enabled);
		fireEvent.click(button);
		expect(onStart).toHaveBeenCalledTimes(enabled ? 1 : 0);
	});

	it("explains why recording cannot start when someone declined", () => {
		render(
			<ConsentStartBar
				granted={1}
				total={2}
				canStart={false}
				hasDeclined
				onStart={() => undefined}
			/>,
		);
		expect(
			screen.getByText("同意しない方がいるため、記録を始められません"),
		).toBeInTheDocument();
		expect(screen.getByText("同意 1 / 2")).toBeInTheDocument();
	});
});

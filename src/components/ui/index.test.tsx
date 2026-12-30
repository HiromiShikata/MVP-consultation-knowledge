import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./index";
import "../../style.css";

describe("primary button contract", () => {
	it("uses the 相談ナレッジ navy primary color", () => {
		render(<Button>保存</Button>);
		expect(getComputedStyle(screen.getByRole("button")).backgroundColor).toBe(
			"rgb(27, 42, 65)",
		);
	});
});

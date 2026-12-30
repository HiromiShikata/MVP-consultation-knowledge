import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProductBrand } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

describe("ProductBrand", () => {
	it("announces the product name exactly once", () => {
		const { container } = render(<ProductBrand productName="相談ナレッジ" />);
		expect(screen.getAllByText("相談ナレッジ")).toHaveLength(1);
		expect(container.textContent?.split("相談ナレッジ")).toHaveLength(2);
	});

	it("hides the product mark from assistive technology", () => {
		const { container } = render(<ProductBrand productName="相談ナレッジ" />);
		const hidden = container.querySelectorAll('[aria-hidden="true"]');
		expect(hidden).toHaveLength(1);
		expect(hidden[0]?.textContent).toBe("相");
	});
});

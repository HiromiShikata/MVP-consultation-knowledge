import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicPageLayout } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

describe("PublicPageLayout", () => {
	it("has a banner with the product name and a main area holding the children", () => {
		render(
			<PublicPageLayout productName="相談ナレッジ" width="narrow">
				<p>本文の内容</p>
			</PublicPageLayout>,
		);
		const banner = screen.getByRole("banner");
		expect(within(banner).getByText("相談ナレッジ")).toBeTruthy();
		const main = screen.getByRole("main");
		expect(within(main).getByText("本文の内容")).toBeTruthy();
	});

	it("tells the narrow and wide widths apart in the rendered output", () => {
		const narrow = render(
			<PublicPageLayout productName="相談ナレッジ" width="narrow">
				<p>本文</p>
			</PublicPageLayout>,
		);
		const narrowHtml = narrow.container.innerHTML;
		narrow.unmount();
		const wide = render(
			<PublicPageLayout productName="相談ナレッジ" width="wide">
				<p>本文</p>
			</PublicPageLayout>,
		);
		expect(wide.container.innerHTML).not.toBe(narrowHtml);
	});
});

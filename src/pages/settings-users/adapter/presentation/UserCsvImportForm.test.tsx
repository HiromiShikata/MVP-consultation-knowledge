import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import UserCsvImportForm from "./UserCsvImportForm";

afterEach(cleanup);

it("lists position and experience start year as optional user CSV columns", () => {
	const { container } = render(
		<UserCsvImportForm
			busy={false}
			errorMessage={null}
			lineErrors={[]}
			result={null}
			invitationUrlOf={(path) => path}
			onSubmit={vi.fn()}
		/>,
	);
	expect(container.textContent).toMatch(/役職/);
	expect(container.textContent).toMatch(/経験開始年/);
	expect(container.textContent).toMatch(/任意/);
	const link = screen.getByRole("link", {
		name: "記入例のファイルをダウンロード",
	});
	const sample = decodeURIComponent(link.getAttribute("href") ?? "");
	expect(sample.split("\n")[0]).toContain("役職");
	expect(sample.split("\n")[0]).toContain("経験開始年");
});

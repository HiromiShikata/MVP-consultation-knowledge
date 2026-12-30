import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CsvFormatGuide } from "./CsvFormatGuide";

afterEach(cleanup);

describe("CsvFormatGuide", () => {
	it("shows the columns and sample rows and links the sample file with the sample text", () => {
		render(
			<CsvFormatGuide
				columns={["組織名", "親の組織名"]}
				sampleRows={[["例 業務支援部", "勤怠サービス（見本）"]]}
				sampleCsvText={
					"組織名,親の組織名\n例 業務支援部,勤怠サービス（見本）\n"
				}
				sampleFileName="organizations-sample.csv"
			/>,
		);
		expect(
			screen.getAllByRole("columnheader").map((cell) => cell.textContent),
		).toEqual(["組織名", "親の組織名"]);
		expect(screen.getByRole("cell", { name: "例 業務支援部" })).toBeTruthy();
		const link = screen.getByRole("link", {
			name: "見本のファイルをダウンロード",
		});
		expect(link.getAttribute("download")).toBe("organizations-sample.csv");
		expect(decodeURIComponent(link.getAttribute("href") ?? "")).toBe(
			"data:text/csv;charset=utf-8,組織名,親の組織名\n例 業務支援部,勤怠サービス（見本）\n",
		);
	});
});

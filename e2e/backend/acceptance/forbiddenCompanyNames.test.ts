import { describe, expect, it } from "vitest";
import { findForbiddenCompanyNames } from "./forbiddenCompanyNames";

describe("findForbiddenCompanyNames", () => {
	it("reports every listed term found in the body", () => {
		expect(
			findForbiddenCompanyNames(
				'{"title":"禁止語Aの相談","owner":"禁止語B"}',
				"禁止語A\n禁止語B\n禁止語C",
			),
		).toEqual(["禁止語A", "禁止語B"]);
	});

	it("uses the listed terms alone when a list is given", () => {
		expect(
			findForbiddenCompanyNames('{"name":"別組織"}', "禁止語A"),
		).toEqual([]);
	});

	it("falls back to company-name shapes other than the sample names when no list is given", () => {
		expect(
			findForbiddenCompanyNames(
				'{"tenant":"勤怠サービス（見本）","other":"別会社","client":"別組織"}',
				undefined,
			),
		).toEqual(["別組織"]);
	});
});

import { describe, expect, it } from "vitest";
import {
	organizationAndDescendantIds,
	organizationRows,
	type OrganizationSummary,
} from "./organizationRows";

const organization = (
	id: string,
	name: string,
	parentId: string | null,
): OrganizationSummary => ({ id, name, parentId, memberCount: 0 });

describe("organizationRows", () => {
	it.each([
		{
			name: "empty list",
			input: [],
			order: [],
		},
		{
			name: "root with children sorted by name at each level",
			input: [
				organization("b", "東支店", "root"),
				organization("root", "本社", null),
				organization("c", "相談部", "root"),
				organization("a", "管理部", "root"),
			],
			order: [
				["本社", 0],
				["管理部", 1],
				["相談部", 1],
				["東支店", 1],
			],
		},
	])("orders rows for $name", ({ input, order }) => {
		const rows = organizationRows(input).map((row) => [row.name, row.depth]);
		expect(rows).toEqual(order);
	});
});

describe("organizationAndDescendantIds", () => {
	it("returns the organization and every organization below it", () => {
		const ids = organizationAndDescendantIds(
			[
				organization("root", "本社", null),
				organization("sales", "相談部", "root"),
				organization("team", "一班", "sales"),
				organization("branch", "東支店", null),
			],
			"sales",
		);
		expect(ids.sort()).toEqual(["sales", "team"]);
	});
});

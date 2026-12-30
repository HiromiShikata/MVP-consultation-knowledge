import { describe, expect, it } from "vitest";
import { ApiError } from "../../../adapter/repository/http/apiRequest";
import { csvLineErrorsOf } from "../adapter/repository/useUsers";

describe("csvLineErrorsOf", () => {
	it.each([
		{
			name: "invalid CSV body",
			failure: new ApiError(422, "invalidCsv", {
				error: {
					code: "invalidCsv",
					errors: [{ line: 2, message: "bad email" }],
				},
			}),
			errors: [{ line: 2, message: "bad email" }],
		},
		{
			name: "other failure",
			failure: new ApiError(403, "forbidden"),
			errors: null,
		},
		{ name: "plain error", failure: new Error("network"), errors: null },
	])("reads the line errors of $name", ({ failure, errors }) => {
		expect(csvLineErrorsOf(failure)).toEqual(errors);
	});
});

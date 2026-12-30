import { describe, expect, it } from "vitest";
import { errorKindOf } from "./errorKindOf";

describe("errorKindOf", () => {
	it.each([
		{
			name: "an Error carrying a message",
			value: new TypeError("面談で話した個人の事情"),
			expected: "TypeError",
		},
		{
			name: "a thrown string",
			value: "面談で話した個人の事情",
			expected: "nonError",
		},
		{ name: "null", value: null, expected: "nonError" },
	])("returns only the kind for $name", ({ value, expected }) => {
		expect(errorKindOf(value)).toBe(expected);
	});
});

import { describe, expect, test } from "vitest";
import { hashPassword, verifyPassword } from "./UserPassword";

describe("password hashing", () => {
	const cases = [
		{
			name: "accepts the same password",
			plain: "correct horse battery staple",
			other: "correct horse battery staple",
			expected: true,
		},
		{
			name: "rejects a different password",
			plain: "correct horse battery staple",
			other: "wrong password",
			expected: false,
		},
	];

	for (const testCase of cases) {
		test(testCase.name, async () => {
			const stored = await hashPassword(testCase.plain);
			expect(await verifyPassword(testCase.other, stored)).toBe(
				testCase.expected,
			);
			expect(stored).not.toContain(testCase.plain);
		});
	}
});

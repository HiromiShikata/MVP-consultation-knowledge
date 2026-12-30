import { describe, expect, it } from "vitest";
import { nextTenantStatusFor, type TenantStatus } from "./tenant";

describe("nextTenantStatusFor", () => {
	it.each([
		{ status: "active" as TenantStatus, next: "stopped" },
		{ status: "stopped" as TenantStatus, next: "active" },
	])("moves $status to $next", ({ status, next }) => {
		expect(nextTenantStatusFor(status)).toBe(next);
	});
});

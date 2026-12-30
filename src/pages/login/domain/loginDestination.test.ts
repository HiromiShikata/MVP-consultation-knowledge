import { describe, expect, it } from "vitest";
import type { PermissionKey } from "../../../domain/entity/Permission";
import { loginDestination } from "./loginDestination";

describe("loginDestination", () => {
	it.each([
		{
			name: "tenant user goes to the tenant home",
			source: {
				tenantSlug: "sample-kintai",
				isSuperAdmin: false,
				permissions: ["askQuestion"] as PermissionKey[],
			},
			path: "/t/sample-kintai/home",
		},
		{
			name: "SuperAdmin goes to the tenant list",
			source: {
				tenantSlug: "sample-kintai",
				isSuperAdmin: true,
				permissions: [] as PermissionKey[],
			},
			path: "/admin/tenants",
		},
		{
			name: "reference document manager goes to the reference document list",
			source: {
				tenantSlug: "sample-kintai",
				isSuperAdmin: false,
				permissions: ["manageReferenceDocuments"] as PermissionKey[],
			},
			path: "/t/sample-kintai/reference-documents",
		},
	])("$name", ({ source, path }) => {
		expect(loginDestination(source)).toBe(path);
	});
});

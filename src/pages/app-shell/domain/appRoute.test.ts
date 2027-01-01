import { describe, expect, it } from "vitest";
import { parseAppRoute, type AppRoute } from "./appRoute";

describe("parseAppRoute", () => {
	it.each<{ path: string; search?: string; route: AppRoute }>([
		{ path: "/login", route: { screen: "login" } },
		{ path: "/", route: { screen: "login" } },
		{
			path: "/invitations/abc",
			route: { screen: "invitationAccept", token: "abc" },
		},
		{ path: "/account", route: { screen: "account" } },
		{ path: "/admin/tenants", route: { screen: "adminTenants" } },
		{ path: "/admin/tenants/new", route: { screen: "adminTenantNew" } },
		{
			path: "/admin/tenants/sample-kintai",
			route: { screen: "adminTenantDetail", slug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/home",
			route: { screen: "home", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/consultations",
			route: {
				screen: "consultations",
				tenantSlug: "sample-kintai",
				query: { tab: "all", q: "", offset: 0 },
			},
		},
		{
			path: "/t/sample-kintai/consultations",
			search: "?tab=confirmed&q=CSV列&offset=20",
			route: {
				screen: "consultations",
				tenantSlug: "sample-kintai",
				query: { tab: "confirmed", q: "CSV列", offset: 20 },
			},
		},
		{
			path: "/t/sample-kintai/questions",
			route: { screen: "questions", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/reference-documents",
			route: { screen: "referenceDocuments", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/reference-documents/rd-1",
			search: "?passage=2",
			route: {
				screen: "referenceDocumentDetail",
				tenantSlug: "sample-kintai",
				referenceDocumentId: "rd-1",
				passage: 2,
				offset: null,
			},
		},
		{
			path: "/t/sample-kintai/reference-documents/rd-1",
			search: "?offset=20",
			route: {
				screen: "referenceDocumentDetail",
				tenantSlug: "sample-kintai",
				referenceDocumentId: "rd-1",
				passage: null,
				offset: 20,
			},
		},
		{
			path: "/t/sample-kintai/settings/general",
			route: { screen: "settingsGeneral", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/settings/organizations",
			search: "?q=本社",
			route: {
				screen: "settingsOrganizations",
				tenantSlug: "sample-kintai",
				q: "本社",
			},
		},
		{
			path: "/t/sample-kintai/settings/organizations/new",
			route: { screen: "settingsOrganizationNew", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/settings/organizations/import",
			route: {
				screen: "settingsOrganizationImport",
				tenantSlug: "sample-kintai",
			},
		},
		{
			path: "/t/sample-kintai/settings/organizations/o1/edit",
			route: {
				screen: "settingsOrganizationEdit",
				tenantSlug: "sample-kintai",
				organizationId: "o1",
			},
		},
		{
			path: "/t/sample-kintai/settings/users",
			search: "?q=&organization=o1",
			route: {
				screen: "settingsUsers",
				tenantSlug: "sample-kintai",
				q: "",
				organization: "o1",
				status: "",
			},
		},
		{
			path: "/t/sample-kintai/settings/users/new",
			route: { screen: "settingsUserNew", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/settings/users/import",
			route: { screen: "settingsUserImport", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/settings/users/u1",
			route: {
				screen: "settingsUserDetail",
				tenantSlug: "sample-kintai",
				userId: "u1",
			},
		},
		{
			path: "/t/sample-kintai/settings/roles",
			route: { screen: "settingsRoles", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/settings/roles/new",
			route: { screen: "settingsRoleNew", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/settings/roles/r1",
			route: {
				screen: "settingsRoleDetail",
				tenantSlug: "sample-kintai",
				roleId: "r1",
			},
		},
		{
			path: "/t/sample-kintai/settings/audit-log",
			search: "?from=2026-12-01&to=&userId=u1",
			route: {
				screen: "settingsAuditLog",
				tenantSlug: "sample-kintai",
				from: "2026-12-01",
				to: "",
				userId: "u1",
			},
		},
		{ path: "/t/sample-kintai/meetings", route: { screen: "notFound" } },
		{
			path: "/t/sample-kintai/settings/billing",
			route: { screen: "settingsBilling", tenantSlug: "sample-kintai" },
		},
		{
			path: "/t/sample-kintai/settings/organizations/o1",
			route: { screen: "notFound" },
		},
	])("parses $path", ({ path, search = "", route }) => {
		expect(parseAppRoute(path, search)).toEqual(route);
	});
});

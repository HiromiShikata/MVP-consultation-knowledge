import { describe, expect, it } from "vitest";
import type { ReferenceDocument } from "../consultation/types";
import {
	type ReferenceDocumentTab,
	ReferenceDocumentListQuery,
} from "./referenceDocumentList";
import {
	isReferenceDocumentVisible,
	listAncestorOrganizationIds,
} from "./referenceDocumentVisibility";

const organizations = [
	{ id: "org-head", name: "本社", parentId: null },
	{ id: "org-sales", name: "相談部", parentId: "org-head" },
	{ id: "org-branch", name: "西支店", parentId: "org-head" },
	{ id: "org-sales-child", name: "相談窓口", parentId: "org-sales" },
];

const document = (
	overrides: Partial<ReferenceDocument> & { id: string },
): ReferenceDocument => ({
	tenantId: "tenant-sample-kintai",
	organizationId: "org-head",
	name: overrides.id,
	kind: "estimate",
	sharedToChildOrganizations: false,
	status: "valid",
	contentType: "text/plain",
	createdByUserId: "user-aoki",
	createdAt: "2026-12-01T00:00:00.000Z",
	updatedAt: "2026-12-01T00:00:00.000Z",
	...overrides,
});

const documents = [
	document({
		id: "shared-head",
		name: "勤怠クラウド料金案内",
		sharedToChildOrganizations: true,
		updatedAt: "2026-12-03T00:00:00.000Z",
	}),
	document({
		id: "head-only",
		name: "CSV取り込み手順",
		kind: "procedure",
		updatedAt: "2026-12-02T00:00:00.000Z",
	}),
	document({
		id: "branch",
		name: "会議室アクセス案内",
		organizationId: "org-branch",
		kind: "guide",
		updatedAt: "2026-12-04T00:00:00.000Z",
	}),
	document({
		id: "pending",
		name: "備品一覧",
		status: "pendingUpdate",
		updatedAt: "2026-12-05T00:00:00.000Z",
	}),
	document({
		id: "other-tenant",
		tenantId: "tenant-other",
		name: "別の資料",
		sharedToChildOrganizations: true,
	}),
];

const query = (
	overrides: Partial<Parameters<typeof ReferenceDocumentListQuery>[0]> = {},
) =>
	ReferenceDocumentListQuery({
		documents: documents.filter(
			(row) => row.tenantId === "tenant-sample-kintai",
		),
		organizations,
		visibleOrganizationIds: new Set(["org-sales"]),
		tab: "all" as ReferenceDocumentTab,
		query: "",
		limit: 20,
		offset: 0,
		...overrides,
	});

describe("listAncestorOrganizationIds", () => {
	it.each([
		{
			name: "a root has no ancestors",
			organizationId: "org-head",
			expected: [],
		},
		{
			name: "a child lists its parent",
			organizationId: "org-sales",
			expected: ["org-head"],
		},
		{
			name: "a grandchild lists parent then root",
			organizationId: "org-sales-child",
			expected: ["org-sales", "org-head"],
		},
		{
			name: "an unknown id has no ancestors",
			organizationId: "org-none",
			expected: [],
		},
	])("$name", ({ organizationId, expected }) => {
		expect(listAncestorOrganizationIds(organizations, organizationId)).toEqual(
			expected,
		);
	});
});

describe("isReferenceDocumentVisible", () => {
	it.each([
		{
			name: "own organization",
			organizationId: "org-sales",
			shared: false,
			visible: ["org-sales"],
			expected: true,
		},
		{
			name: "parent organization without sharing",
			organizationId: "org-head",
			shared: false,
			visible: ["org-sales"],
			expected: false,
		},
		{
			name: "parent organization shared to children",
			organizationId: "org-head",
			shared: true,
			visible: ["org-sales"],
			expected: true,
		},
		{
			name: "shared to children but viewer is a sibling",
			organizationId: "org-head",
			shared: true,
			visible: ["org-branch"],
			expected: true,
		},
		{
			name: "child organization shared is not visible to parent viewer",
			organizationId: "org-sales",
			shared: true,
			visible: ["org-head"],
			expected: false,
		},
		{
			name: "no viewable organization",
			organizationId: "org-head",
			shared: true,
			visible: [],
			expected: false,
		},
	])("$name -> $expected", ({ organizationId, shared, visible, expected }) => {
		expect(
			isReferenceDocumentVisible({
				document: document({
					id: "d",
					organizationId,
					sharedToChildOrganizations: shared,
				}),
				visibleOrganizationIds: new Set(visible),
				organizations,
			}),
		).toBe(expected);
	});
});

describe("ReferenceDocumentListQuery", () => {
	it.each([
		{
			name: "lists only the documents the viewer can see, from the tenant",
			input: {},
			ids: ["shared-head"],
			total: 1,
		},
		{
			name: "filters the valid tab",
			input: { tab: "valid" as const },
			ids: ["shared-head"],
			total: 1,
		},
		{
			name: "filters the pendingUpdate tab",
			input: {
				tab: "pendingUpdate" as const,
				visibleOrganizationIds: new Set(["org-head"]),
			},
			ids: ["pending"],
			total: 1,
		},
		{
			name: "matches the name partially and ignores surrounding spaces",
			input: { query: " 料金 " },
			ids: ["shared-head"],
			total: 1,
		},
		{
			name: "applies offset and limit after filtering",
			input: {
				visibleOrganizationIds: new Set(["org-head", "org-branch"]),
				limit: 2,
				offset: 1,
			},
			ids: ["branch", "shared-head"],
			total: 4,
		},
		{
			name: "orders by updatedAt descending",
			input: { visibleOrganizationIds: new Set(["org-head", "org-branch"]) },
			ids: ["pending", "branch", "shared-head", "head-only"],
			total: 4,
		},
	])("$name", ({ input, ids, total }) => {
		const result = query(input);
		expect(result.items.map((item) => item.id)).toEqual(ids);
		expect(result.total).toBe(total);
	});

	it("counts all visible documents by status regardless of the tab", () => {
		expect(query({ tab: "valid" as const }).counts).toEqual({
			all: 1,
			valid: 1,
			pendingUpdate: 0,
		});
		expect(
			query({ visibleOrganizationIds: new Set(["org-head"]) }).counts,
		).toEqual({ all: 3, valid: 2, pendingUpdate: 1 });
	});

	it("returns the organization name and the list item fields", () => {
		const [item] = query({ tab: "valid" as const }).items;
		expect(item).toEqual({
			id: "shared-head",
			name: "勤怠クラウド料金案内",
			kind: "estimate",
			organization: { id: "org-head", name: "本社" },
			sharedToChildOrganizations: true,
			status: "valid",
			updatedAt: "2026-12-03T00:00:00.000Z",
		});
	});
});

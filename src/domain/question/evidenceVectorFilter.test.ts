import { describe, expect, it } from "vitest";
import {
	canViewConsultation,
	canViewReferenceDocument,
	type OrganizationViewScope,
} from "../consultation/consultationVisibility";
import type { Organization } from "../entity/Organization";
import type { QuestionCaller } from "../usecase/questionPorts";
import {
	EVIDENCE_VECTOR_TOP_K,
	type EvidenceVectorFilter,
	evidenceVectorFilterGroups,
} from "./evidenceVectorFilter";
import type { EvidenceVectorMetadata } from "../usecase/evidenceVectorIndex";

const tenantId = "tenant";
const organizations: Organization[] = [
	{ id: "root", tenantId, name: "Root", parentId: null },
	{ id: "sales", tenantId, name: "Sales", parentId: "root" },
	{ id: "sales-east", tenantId, name: "Sales East", parentId: "sales" },
	{ id: "hr", tenantId, name: "HR", parentId: "root" },
	{ id: "other-root", tenantId, name: "Other", parentId: null },
];

const callerWith = (
	askScope: OrganizationViewScope,
	documentScope?: OrganizationViewScope,
	userId = "user-1",
): QuestionCaller => ({
	tenantId,
	userId,
	askScope,
	documentScope,
	canViewScreenCaptures: false,
	organizations,
});

const all: OrganizationViewScope = { kind: "all" };
const scopeOf = (...organizationIds: string[]): OrganizationViewScope => ({
	kind: "organizations",
	organizationIds,
});

// Applies a filter as Vectorize does: every key must match, and {$in} means membership.
const filterMatches = (
	filter: EvidenceVectorFilter,
	metadata: EvidenceVectorMetadata,
): boolean =>
	Object.entries(filter).every(([key, expected]) => {
		const actual = (metadata as Record<string, unknown>)[key];
		if (typeof expected === "object" && expected !== null && "$in" in expected)
			return expected.$in.includes(actual as string);
		return actual === expected;
	});

const sorted = (values: string[]) => [...values].sort();

describe("evidenceVectorFilterGroups", () => {
	it("keeps the nearest-neighbour candidate count at 100", () => {
		expect(EVIDENCE_VECTOR_TOP_K).toBe(100);
	});

	it("needs no organization or assignee key when both scopes are the whole tenant", () => {
		const groups = evidenceVectorFilterGroups(callerWith(all, all));
		expect(groups).toHaveLength(2);
		expect(groups).toEqual(
			expect.arrayContaining([
				{ kind: "consultationPassage" },
				{ kind: "referenceDocumentPassage" },
			]),
		);
	});

	it("adds the caller as assignee and the scope organizations for a limited consultation scope", () => {
		const groups = evidenceVectorFilterGroups(
			callerWith(scopeOf("sales"), all, "user-1"),
		);
		expect(groups).toEqual(
			expect.arrayContaining([
				{ kind: "consultationPassage", assigneeUserId: "user-1" },
				{
					kind: "consultationPassage",
					organizationId: { $in: ["sales"] },
				},
			]),
		);
	});

	it("omits the organization group and never emits an empty $in when the organization list is empty", () => {
		const groups = evidenceVectorFilterGroups(callerWith(scopeOf(), scopeOf()));
		for (const group of groups)
			for (const value of Object.values(group))
				if (typeof value === "object" && value !== null && "$in" in value)
					expect(value.$in.length).toBeGreaterThan(0);
		expect(groups).not.toContainEqual(
			expect.objectContaining({
				kind: "consultationPassage",
				organizationId: expect.anything(),
			}),
		);
	});

	it("uses the document scope for reference documents and keeps the ask scope for consultations", () => {
		const groups = evidenceVectorFilterGroups(
			callerWith(all, scopeOf("hr"), "user-1"),
		);
		expect(groups).toContainEqual({ kind: "consultationPassage" });
		expect(groups).toContainEqual({
			kind: "referenceDocumentPassage",
			organizationId: { $in: ["hr"] },
		});
		expect(groups).not.toContainEqual({ kind: "referenceDocumentPassage" });
	});

	it("falls back to the ask scope for reference documents when no document scope is given", () => {
		const groups = evidenceVectorFilterGroups(callerWith(scopeOf("sales")));
		expect(groups).toContainEqual({
			kind: "referenceDocumentPassage",
			organizationId: { $in: ["sales"] },
		});
	});

	it("reaches shared documents of the scope organization and all of its ancestors", () => {
		const groups = evidenceVectorFilterGroups(
			callerWith(scopeOf("sales-east")),
		);
		const shared = groups.find(
			(group) =>
				group.kind === "referenceDocumentPassage" &&
				group.sharedToChildOrganizations === true,
		);
		if (shared === undefined) throw new Error("shared group is missing");
		expect(sorted((shared.organizationId as { $in: string[] }).$in)).toEqual(
			sorted(["root", "sales", "sales-east"]),
		);
	});

	it("never produces more than four groups", () => {
		const scopes = [all, scopeOf("sales-east", "hr"), scopeOf()];
		for (const askScope of scopes)
			for (const documentScope of scopes)
				expect(
					evidenceVectorFilterGroups(callerWith(askScope, documentScope))
						.length,
				).toBeLessThanOrEqual(4);
	});

	it.each([
		{
			name: "a limited consultation scope and a limited document scope",
			askScope: scopeOf("sales-east"),
			documentScope: scopeOf("hr"),
			userId: "user-1",
		},
		{
			name: "a limited scope that contains the caller's own assignments",
			askScope: scopeOf("hr"),
			documentScope: undefined,
			userId: "user-2",
		},
		{
			name: "an empty scope",
			askScope: scopeOf(),
			documentScope: scopeOf(),
			userId: "user-1",
		},
		{
			name: "the whole tenant",
			askScope: all,
			documentScope: all,
			userId: "user-1",
		},
	])(
		"matches exactly the records the visibility rules allow for $name",
		({ askScope, documentScope, userId }) => {
			const caller = callerWith(askScope, documentScope, userId);
			const groups = evidenceVectorFilterGroups(caller);
			const assignees = ["user-1", "user-2"];
			const organizationIds = organizations.map((item) => item.id);
			const records: EvidenceVectorMetadata[] = [];
			for (const organizationId of organizationIds)
				for (const assigneeUserId of assignees)
					records.push({
						kind: "consultationPassage",
						organizationId,
						assigneeUserId,
					});
			for (const organizationId of organizationIds)
				for (const sharedToChildOrganizations of [true, false])
					records.push({
						kind: "referenceDocumentPassage",
						organizationId,
						sharedToChildOrganizations,
					});
			for (const record of records) {
				const visible =
					record.kind === "consultationPassage"
						? canViewConsultation(
								{
									assigneeUserId: record.assigneeUserId,
									organizationId: record.organizationId,
								},
								{ userId },
								askScope,
							)
						: canViewReferenceDocument(
								{
									organizationId: record.organizationId,
									sharedToChildOrganizations: record.sharedToChildOrganizations,
								},
								documentScope ?? askScope,
								organizations,
							);
				const reached = groups.some((group) => filterMatches(group, record));
				expect({ record, reached }).toEqual({ record, reached: visible });
			}
		},
	);
});

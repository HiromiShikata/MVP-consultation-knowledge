import { listDescendantOrganizationIds } from "../entity/Organization";
import type { EvidenceVectorFilter } from "../usecase/evidenceVectorIndex";
import type { OrganizationViewScope } from "../consultation/consultationVisibility";
import type { QuestionCaller } from "../usecase/questionPorts";

/** Vectorize returns at most 100 ids when neither values nor metadata are requested. */
export const EVIDENCE_VECTOR_TOP_K = 100;

const organizationIdsOf = (scope: OrganizationViewScope): string[] =>
	scope.kind === "organizations" ? scope.organizationIds : [];

/**
 * The filter groups whose union contains every candidate the caller may see.
 * Each group is a superset of one visibility rule, and the D1 re-read applies
 * the exact rule. Groups never contain an `$in` over an empty list.
 */
export function evidenceVectorFilterGroups(
	caller: QuestionCaller,
): EvidenceVectorFilter[] {
	const groups: EvidenceVectorFilter[] = [];
	const askScope = caller.askScope;
	if (askScope.kind === "all") {
		groups.push({ kind: "consultationPassage" });
	} else {
		groups.push({
			kind: "consultationPassage",
			assigneeUserId: caller.userId,
		});
		const ids = organizationIdsOf(askScope);
		if (ids.length > 0)
			groups.push({
				kind: "consultationPassage",
				organizationId: { $in: ids },
			});
	}
	const documentScope = caller.documentScope ?? caller.askScope;
	if (documentScope.kind === "all") {
		groups.push({ kind: "referenceDocumentPassage" });
	} else {
		const ids = organizationIdsOf(documentScope);
		if (ids.length > 0) {
			groups.push({
				kind: "referenceDocumentPassage",
				organizationId: { $in: ids },
			});
			const ancestors = ancestorsOrSelf(caller, ids);
			groups.push({
				kind: "referenceDocumentPassage",
				sharedToChildOrganizations: true,
				organizationId: { $in: ancestors },
			});
		}
	}
	return groups;
}

/** A shared document is visible when one of the viewed organizations is one of its descendants. */
function ancestorsOrSelf(caller: QuestionCaller, ids: string[]): string[] {
	const result = new Set<string>(ids);
	for (const organization of caller.organizations)
		if (
			ids.some((id) =>
				listDescendantOrganizationIds(
					caller.organizations,
					organization.id,
				).includes(id),
			)
		)
			result.add(organization.id);
	return [...result];
}

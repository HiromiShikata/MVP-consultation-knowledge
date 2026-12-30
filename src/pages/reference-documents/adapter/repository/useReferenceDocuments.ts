import { useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type {
	ReferenceDocumentKindCode,
	ReferenceDocumentStatusCode,
	ReferenceDocumentTab,
} from "../../domain/referenceDocumentList";

export type ReferenceDocumentListItem = {
	id: string;
	name: string;
	kind: ReferenceDocumentKindCode;
	organization: { id: string; name: string };
	sharedToChildOrganizations: boolean;
	status: ReferenceDocumentStatusCode;
	updatedAt: string;
};

export type ReferenceDocumentListResponse = {
	items: ReferenceDocumentListItem[];
	total: number;
	limit: number;
	offset: number;
	counts: { all: number; valid: number; pendingUpdate: number };
};

export type ReferenceDocumentListState =
	| { status: "loading" }
	| { status: "failed" }
	| { status: "ready"; data: ReferenceDocumentListResponse };

export type ReferenceDocumentListParams = {
	tab: ReferenceDocumentTab;
	q: string;
	offset: number;
	limit: number;
};

export function useReferenceDocuments(
	params: ReferenceDocumentListParams,
	enabled: boolean,
): ReferenceDocumentListState & { reload: () => void } {
	const [state, setState] = useState<ReferenceDocumentListState>({
		status: "loading",
	});
	const [attempt, setAttempt] = useState(0);
	const { tab, q, offset, limit } = params;
	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		setState({ status: "loading" });
		const search = new URLSearchParams({
			tab,
			q,
			offset: String(offset),
			limit: String(limit),
		});
		apiRequest<ReferenceDocumentListResponse>(
			`/reference-documents?${search.toString()}`,
		)
			.then((data) => {
				if (!cancelled) setState({ status: "ready", data });
			})
			.catch(() => {
				if (!cancelled) setState({ status: "failed" });
			});
		return () => {
			cancelled = true;
		};
	}, [tab, q, offset, limit, attempt, enabled]);
	return { ...state, reload: () => setAttempt((value) => value + 1) };
}

export type ReferenceDocumentInput = {
	previousReferenceDocumentId?: string | null;
	version?: string | null;
	issuingDepartment?: string | null;
	lastUpdatedAt?: string | null;
	url?: string | null;
	name: string;
	kind: ReferenceDocumentKindCode;
	organizationId: string;
	sharedToChildOrganizations: boolean;
	contentType: "text/plain" | "text/markdown";
	text: string;
};

export const createReferenceDocument = (input: ReferenceDocumentInput) =>
	apiRequest<{ id: string; passageCount: number }>("/reference-documents", {
		method: "POST",
		body: JSON.stringify(input),
	});

export type ManageableOrganization = { id: string; name: string };

export type ManageableOrganizationsState =
	| { status: "loading" }
	| { status: "failed" }
	| { status: "ready"; organizations: ManageableOrganization[] };

// The organizations a user may register a reference document into.
export function useManageableReferenceDocumentOrganizations(
	enabled: boolean,
): ManageableOrganizationsState {
	const [state, setState] = useState<ManageableOrganizationsState>({
		status: "loading",
	});
	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		apiRequest<{ organizations: ManageableOrganization[] }>(
			"/reference-documents/manageable-organizations",
		)
			.then((result) => {
				if (!cancelled)
					setState({ status: "ready", organizations: result.organizations });
			})
			.catch(() => {
				if (!cancelled) setState({ status: "failed" });
			});
		return () => {
			cancelled = true;
		};
	}, [enabled]);
	return state;
}

import { useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";
import type {
	ReferenceDocumentKindCode,
	ReferenceDocumentStatusCode,
} from "../../../reference-documents/domain/referenceDocumentList";

export type ReferenceDocumentDetailResponse = {
	version: string | null;
	issuingDepartment: string | null;
	lastUpdatedAt: string | null;
	url: string | null;
	id: string;
	name: string;
	kind: ReferenceDocumentKindCode;
	organization: { id: string; name: string };
	sharedToChildOrganizations: boolean;
	status: ReferenceDocumentStatusCode;
	contentType: "text/plain" | "text/markdown";
	passages: {
		items: {
			id: string;
			sequence: number;
			text: string;
			heading: string | null;
		}[];
		total: number;
		limit: number;
		offset: number;
	};
};

export type ReferenceDocumentDetailState =
	| { status: "loading" }
	| { status: "failed" }
	| { status: "notFound" }
	| { status: "ready"; data: ReferenceDocumentDetailResponse };

export function useReferenceDocumentDetail(
	referenceDocumentId: string,
	params: { offset: number; limit: number },
	enabled: boolean,
): ReferenceDocumentDetailState {
	const [state, setState] = useState<ReferenceDocumentDetailState>({
		status: "loading",
	});
	const { offset, limit } = params;
	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		setState({ status: "loading" });
		const search = new URLSearchParams({
			offset: String(offset),
			limit: String(limit),
		});
		apiRequest<ReferenceDocumentDetailResponse>(
			`/reference-documents/${encodeURIComponent(referenceDocumentId)}?${search.toString()}`,
		)
			.then((data) => {
				if (!cancelled) setState({ status: "ready", data });
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				const notFound = error instanceof ApiError && error.code === "notFound";
				setState({ status: notFound ? "notFound" : "failed" });
			});
		return () => {
			cancelled = true;
		};
	}, [referenceDocumentId, offset, limit, enabled]);
	return state;
}

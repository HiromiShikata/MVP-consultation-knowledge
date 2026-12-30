import { useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";

type PreviousDocument = { id: string; name: string; organizationId: string };
type PreviousDocumentsState =
	| { status: "loading" }
	| { status: "failed" }
	| { status: "ready"; documents: PreviousDocument[] };
type DocumentPage = {
	items: { id: string; name: string; organization: { id: string } }[];
	total: number;
};

export function useReferenceDocumentPreviousVersions(
	enabled: boolean,
): PreviousDocumentsState {
	const [state, setState] = useState<PreviousDocumentsState>({
		status: "loading",
	});
	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		async function load(): Promise<PreviousDocument[]> {
			const documents: PreviousDocument[] = [];
			let offset = 0;
			while (true) {
				const query = new URLSearchParams({
					tab: "all",
					limit: "100",
					offset: String(offset),
				});
				const page = await apiRequest<DocumentPage>(
					`/reference-documents?${query}`,
				);
				documents.push(
					...page.items.map((item) => ({
						id: item.id,
						name: item.name,
						organizationId: item.organization.id,
					})),
				);
				offset += page.items.length;
				if (offset >= page.total) return documents;
				if (page.items.length === 0)
					throw new Error("Document pagination returned no items");
			}
		}
		setState({ status: "loading" });
		load()
			.then((documents) => {
				if (!cancelled) setState({ status: "ready", documents });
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

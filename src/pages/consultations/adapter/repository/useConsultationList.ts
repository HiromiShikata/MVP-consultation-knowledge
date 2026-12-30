import { useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";
import {
	CONSULTATION_PAGE_SIZE,
	type ConsultationListQuery,
} from "../../domain/consultationListQuery";
import type { ConsultationListResponse } from "../../domain/consultationListItem";
import type { ConsultationListState } from "../../domain/consultationListState";

export function useConsultationList(
	query: ConsultationListQuery,
	reloadKey: number,
): ConsultationListState {
	const [state, setState] = useState<ConsultationListState>({
		status: "loading",
	});
	useEffect(() => {
		let active = true;
		setState({ status: "loading" });
		const params = new URLSearchParams({
			tab: query.tab,
			limit: String(CONSULTATION_PAGE_SIZE),
			offset: String(query.offset),
		});
		if (query.q !== "") params.set("q", query.q);
		apiRequest<ConsultationListResponse>(`/consultations?${params.toString()}`)
			.then((data) => {
				if (active) setState({ status: "ready", data });
			})
			.catch((error: unknown) => {
				if (!active) return;
				setState(
					error instanceof ApiError && error.status === 403
						? { status: "forbidden" }
						: { status: "failed" },
				);
			});
		return () => {
			active = false;
		};
	}, [query.tab, query.q, query.offset, reloadKey]);
	return state;
}

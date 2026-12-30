import type { ConsultationListResponse } from "./consultationListItem";

export type ConsultationListState =
	| { status: "loading" }
	| { status: "ready"; data: ConsultationListResponse }
	| { status: "forbidden" }
	| { status: "failed" };

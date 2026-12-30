import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type { ConsultationDetailView } from "../../domain/consultationDetailView";

export type PrivacyNoticeView = {
	id: string;
	version: number;
	items: { label: string; value: string }[];
};

export type ConsentPageData = {
	consultation: ConsultationDetailView;
	notice: PrivacyNoticeView;
};

export type ConsentPageState =
	| { status: "loading" }
	| { status: "ready"; data: ConsentPageData }
	| { status: "forbidden" }
	| { status: "notFound" }
	| { status: "failed" };

export function useConsultationConsent(consultationId: string) {
	const [state, setState] = useState<ConsentPageState>({ status: "loading" });
	const [reloadKey, setReloadKey] = useState(0);
	useEffect(() => {
		let active = true;
		Promise.all([
			apiRequest<ConsultationDetailView>(
				`/consultations/${encodeURIComponent(consultationId)}`,
			),
			apiRequest<PrivacyNoticeView>("/privacy-notice"),
		])
			.then(([consultation, notice]) => {
				if (active)
					setState({ status: "ready", data: { consultation, notice } });
			})
			.catch((error: unknown) => {
				if (!active) return;
				const status =
					typeof error === "object" && error !== null && "status" in error
						? (error as { status: number }).status
						: 0;
				setState({
					status:
						status === 403
							? "forbidden"
							: status === 404
								? "notFound"
								: "failed",
				});
			});
		return () => {
			active = false;
		};
	}, [consultationId, reloadKey]);
	const reload = useCallback(() => setReloadKey((value) => value + 1), []);
	return { state, reload };
}

export async function decideConsent(input: {
	consultationId: string;
	participantId: string;
	decision: "granted" | "declined";
	privacyNoticeVersionId: string;
}) {
	return apiRequest(
		`/consultations/${encodeURIComponent(input.consultationId)}/participants/${encodeURIComponent(input.participantId)}/consent`,
		{
			method: "PUT",
			body: JSON.stringify({
				decision: input.decision,
				privacyNoticeVersionId: input.privacyNoticeVersionId,
			}),
		},
	);
}

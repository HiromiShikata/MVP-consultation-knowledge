import { useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";

export type ConsultationOptions = {
	assignees: {
		id: string;
		name: string;
		organization: { id: string; name: string };
	}[];
	organizations: { id: string; name: string }[];
	referenceDocuments: { id: string; name: string }[];
};

export type ConsultationOptionsState =
	| { status: "loading" }
	| { status: "ready"; data: ConsultationOptions }
	| { status: "forbidden" }
	| { status: "failed" };

export function useConsultationOptions(): ConsultationOptionsState {
	const [state, setState] = useState<ConsultationOptionsState>({
		status: "loading",
	});
	useEffect(() => {
		let active = true;
		apiRequest<ConsultationOptions>("/consultation-options")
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
	}, []);
	return state;
}

export async function createConsultation(
	body: unknown,
): Promise<{ id: string }> {
	return apiRequest<{ id: string }>("/consultations", {
		method: "POST",
		body: JSON.stringify(body),
	});
}

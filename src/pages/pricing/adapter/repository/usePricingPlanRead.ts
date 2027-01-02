import { useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type {
	PricingPlanReadState,
	PricingPlanResponse,
} from "../../domain/PricingPlan";

export function toPricingPlanFailure(error: unknown): PricingPlanReadState {
	const httpStatus =
		error instanceof Error && /^\d{3}$/.test(error.message)
			? Number(error.message)
			: null;
	if (httpStatus === 404) return { status: "notOpen" };
	if (httpStatus === 403) return { status: "forbidden" };
	return { status: "error", httpStatus };
}

export function usePricingPlanRead(): PricingPlanReadState {
	const [state, setState] = useState<PricingPlanReadState>({
		status: "loading",
	});
	useEffect(() => {
		let active = true;
		apiRequest<PricingPlanResponse>("/plan")
			.then((response) => {
				if (active) setState({ status: "ready", plan: response.plan });
			})
			.catch((error: unknown) => {
				if (active) setState(toPricingPlanFailure(error));
			});
		return () => {
			active = false;
		};
	}, []);
	return state;
}

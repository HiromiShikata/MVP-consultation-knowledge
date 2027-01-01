import { useCallback, useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";
import type { TenantUsageResponse } from "../../domain/usageView";

export type TenantUsageState = "loading" | "none" | "ready" | "failed";

export function useTenantUsage() {
	const [state, setState] = useState<TenantUsageState>("loading");
	const [usage, setUsage] = useState<TenantUsageResponse | null>(null);
	const [failure, setFailure] = useState<unknown>(null);
	const load = useCallback(
		() =>
			apiRequest<TenantUsageResponse>("/tenant/usage").then(
				(value) => {
					setUsage(value);
					setFailure(null);
					setState("ready");
				},
				(reason: unknown) => {
					setUsage(null);
					if (reason instanceof ApiError && reason.status === 404) {
						setFailure(null);
						setState("none");
						return;
					}
					setFailure(reason);
					setState("failed");
				},
			),
		[],
	);
	useEffect(() => {
		void load();
	}, [load]);
	const reload = useCallback(() => {
		setState("loading");
		void load();
	}, [load]);
	return { state, usage, failure, reload };
}

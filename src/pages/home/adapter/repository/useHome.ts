import { useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";
import type { HomeData } from "../../domain/homeData";

export type HomeState =
	| { status: "loading" }
	| { status: "ready"; data: HomeData }
	| { status: "forbidden" }
	| { status: "failed" };

export function useHome(reloadKey: number): HomeState {
	const [state, setState] = useState<HomeState>({ status: "loading" });
	useEffect(() => {
		let active = true;
		setState({ status: "loading" });
		apiRequest<HomeData>("/home")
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
	}, [reloadKey]);
	return state;
}

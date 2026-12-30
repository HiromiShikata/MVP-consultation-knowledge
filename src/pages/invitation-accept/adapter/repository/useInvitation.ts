import { useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";

export type Invitation = { name: string; email: string; tenantName: string };

export type InvitationState =
	| { status: "loading" }
	| { status: "invalid" }
	| { status: "failed" }
	| { status: "ready"; invitation: Invitation };

const INVALID_STATUSES = [404, 410];

export function useInvitation(token: string, reloadKey = 0): InvitationState {
	const [state, setState] = useState<InvitationState>({ status: "loading" });
	useEffect(() => {
		setState({ status: "loading" });
		apiRequest<Invitation>(`/invitations/${encodeURIComponent(token)}`)
			.then((invitation) => setState({ status: "ready", invitation }))
			.catch((error: unknown) =>
				setState(
					error instanceof ApiError && INVALID_STATUSES.includes(error.status)
						? { status: "invalid" }
						: { status: "failed" },
				),
			);
	}, [token, reloadKey]);
	return state;
}

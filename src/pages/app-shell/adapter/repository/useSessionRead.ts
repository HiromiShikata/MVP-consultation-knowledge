import { useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type { PermissionKey } from "../../../../domain/entity/Permission";

export type Session = {
	id: string;
	name: string;
	email: string;
	tenantId: string;
	tenantName: string;
	tenantSlug: string;
	isSuperAdmin: boolean;
	permissions: PermissionKey[];
};

export type SessionState =
	| { status: "loading" }
	| { status: "anonymous" }
	| { status: "signedIn"; session: Session };

export function useSessionRead(): SessionState {
	const [state, setState] = useState<SessionState>({ status: "loading" });
	useEffect(() => {
		apiRequest<Session>("/me")
			.then((session) => setState({ status: "signedIn", session }))
			.catch(() => setState({ status: "anonymous" }));
	}, []);
	return state;
}

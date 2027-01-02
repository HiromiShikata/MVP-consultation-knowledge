import { useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type { PermissionKey } from "../../../../domain/entity/Permission";
import { SESSION_CHANGED_EVENT } from "../../domain/sessionChanged";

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
	const [readCount, setReadCount] = useState(0);
	useEffect(() => {
		apiRequest<Session>("/me")
			.then((session) => setState({ status: "signedIn", session }))
			.catch(() => setState({ status: "anonymous" }));
	}, [readCount]);
	useEffect(() => {
		const reread = () => setReadCount((count) => count + 1);
		window.addEventListener(SESSION_CHANGED_EVENT, reread);
		return () => window.removeEventListener(SESSION_CHANGED_EVENT, reread);
	}, []);
	return state;
}

import { useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
export type AppShellMe = { name: string; email: string; tenantName: string };
export function useAppShellMe() {
	const [me, setMe] = useState<AppShellMe | null>(null);
	useEffect(() => {
		apiRequest<AppShellMe>("/me")
			.then(setMe)
			.catch(() => undefined);
	}, []);
	return me;
}

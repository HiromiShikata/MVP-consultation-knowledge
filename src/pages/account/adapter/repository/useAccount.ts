import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";

export type Account = {
	name: string;
	email: string;
	tenantName: string;
	organizationName: string | null;
};

export type AccountUpdate = {
	name: string;
	email: string;
	currentPassword?: string;
	password?: string;
};

export function useAccount() {
	const [account, setAccount] = useState<Account | null>(null);
	const [loadError, setLoadError] = useState(false);
	const reload = useCallback(() => {
		apiRequest<Account>("/me")
			.then((result) => {
				setAccount(result);
				setLoadError(false);
			})
			.catch(() => setLoadError(true));
	}, []);
	useEffect(reload, [reload]);
	const save = (update: AccountUpdate) =>
		apiRequest<{ ok: true }>("/me", {
			method: "PUT",
			body: JSON.stringify(update),
		}).then(() =>
			setAccount(
				(current) =>
					current && { ...current, name: update.name, email: update.email },
			),
		);
	return { account, loadError, reload, save };
}

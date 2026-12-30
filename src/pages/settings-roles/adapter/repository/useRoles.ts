import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type { RoleInput, RoleSummary } from "../../domain/role";

export function useRoles() {
	const [roles, setRoles] = useState<RoleSummary[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	const reload = useCallback(() => {
		apiRequest<{ roles: RoleSummary[] }>("/roles")
			.then((result) => {
				setRoles(result.roles);
				setLoadError(false);
			})
			.catch(() => setLoadError(true));
	}, []);
	useEffect(reload, [reload]);
	return { roles, loadError, reload };
}

export const createRole = (input: RoleInput) =>
	apiRequest<RoleSummary>("/roles", {
		method: "POST",
		body: JSON.stringify(input),
	});

export const updateRole = (roleId: string, input: RoleInput) =>
	apiRequest<RoleSummary>(`/roles/${encodeURIComponent(roleId)}`, {
		method: "PUT",
		body: JSON.stringify(input),
	});

export const deleteRole = (roleId: string) =>
	apiRequest<void>(`/roles/${encodeURIComponent(roleId)}`, {
		method: "DELETE",
	});

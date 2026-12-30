import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type { AdminTenant, TenantStatus } from "../../domain/tenant";

export type TenantCreateInput = {
	slug: string;
	companyName: string;
	industry: string;
	ownerName: string;
	ownerEmail: string;
};

export function useAdminTenants() {
	const [tenants, setTenants] = useState<AdminTenant[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	const reload = useCallback(() => {
		apiRequest<{ tenants: AdminTenant[] }>("/admin/tenants")
			.then((result) => {
				setTenants(result.tenants);
				setLoadError(false);
			})
			.catch(() => setLoadError(true));
	}, []);
	useEffect(reload, [reload]);
	return { tenants, loadError, reload };
}

export const createAdminTenant = (input: TenantCreateInput) =>
	apiRequest<{ tenantId: string; invitationPath: string }>("/admin/tenants", {
		method: "POST",
		body: JSON.stringify(input),
	});

export const updateAdminTenantStatus = (slug: string, status: TenantStatus) =>
	apiRequest<void>(`/admin/tenants/${encodeURIComponent(slug)}/status`, {
		method: "PUT",
		body: JSON.stringify({ status }),
	});

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type {
	AdminTenant,
	AdminTenantUsage,
} from "../../../admin-tenants/domain/tenant";

export function useAdminTenant(slug: string) {
	const [tenant, setTenant] = useState<AdminTenant | null>(null);
	const [usage, setUsage] = useState<AdminTenantUsage | null>(null);
	const [loadError, setLoadError] = useState(false);
	const reload = useCallback(() => {
		apiRequest<{ tenant: AdminTenant; usage: AdminTenantUsage }>(
			`/admin/tenants/${encodeURIComponent(slug)}`,
		)
			.then((result) => {
				setTenant(result.tenant);
				setUsage(result.usage);
				setLoadError(false);
			})
			.catch(() => setLoadError(true));
	}, [slug]);
	useEffect(reload, [reload]);
	return { tenant, usage, loadError, reload };
}

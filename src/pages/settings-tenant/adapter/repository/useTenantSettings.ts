import { useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";

export type TenantSettings = {
	companyName: string;
	industry: string;
	retentionDays: number;
	minimumExperienceYears: number;
};

export function useTenantSettings() {
	const [settings, setSettings] = useState<TenantSettings | null>(null);
	const [loadError, setLoadError] = useState(false);
	useEffect(() => {
		apiRequest<TenantSettings>("/tenant")
			.then(setSettings)
			.catch(() => setLoadError(true));
	}, []);
	const save = (next: TenantSettings) =>
		apiRequest<TenantSettings>("/tenant", {
			method: "PUT",
			body: JSON.stringify(next),
		}).then(setSettings);
	return { settings, loadError, save };
}

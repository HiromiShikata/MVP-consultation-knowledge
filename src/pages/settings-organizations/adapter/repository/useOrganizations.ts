import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type { OrganizationSummary } from "../../domain/organizationRows";

export type OrganizationInput = { name: string; parentId: string | null };

export type OrganizationCsvResult = {
	ok: boolean;
	importedCount: number;
	errors: Array<{ line: number; message: string }>;
};

export function useOrganizations() {
	const [organizations, setOrganizations] = useState<
		OrganizationSummary[] | null
	>(null);
	const [loadError, setLoadError] = useState(false);
	const reload = useCallback(() => {
		apiRequest<{ organizations: OrganizationSummary[] }>("/organizations")
			.then((result) => {
				setOrganizations(result.organizations);
				setLoadError(false);
			})
			.catch(() => setLoadError(true));
	}, []);
	useEffect(reload, [reload]);
	return { organizations, loadError, reload };
}

export function useOrganizationDetail(organizationId: string) {
	const { organizations, loadError } = useOrganizations();
	return {
		organization:
			organizations?.find(
				(organization) => organization.id === organizationId,
			) ?? null,
		loadError,
		loaded: organizations !== null,
	};
}

export const createOrganization = (input: OrganizationInput) =>
	apiRequest<OrganizationSummary>("/organizations", {
		method: "POST",
		body: JSON.stringify(input),
	});

export const updateOrganization = (
	organizationId: string,
	input: OrganizationInput,
) =>
	apiRequest<OrganizationSummary>(`/organizations/${organizationId}`, {
		method: "PUT",
		body: JSON.stringify(input),
	});

export const importOrganizationCsv = (csvText: string) =>
	apiRequest<OrganizationCsvResult>("/organizations/csv", {
		method: "POST",
		headers: { "content-type": "text/csv" },
		body: csvText,
	});

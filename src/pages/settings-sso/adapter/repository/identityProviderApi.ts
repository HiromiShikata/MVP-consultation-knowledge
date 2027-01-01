import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type {
	IdentityProviderInput,
	IdentityProviderView,
} from "../../domain/identityProvider";

export const getIdentityProvider = () =>
	apiRequest<IdentityProviderView>("/tenant/identity-provider");

export const saveIdentityProvider = (input: IdentityProviderInput) =>
	apiRequest<IdentityProviderView>("/tenant/identity-provider", {
		method: "PUT",
		body: JSON.stringify(input),
	});

export const getCurrentTenantSlug = () =>
	apiRequest<{ tenantSlug: string }>("/me");

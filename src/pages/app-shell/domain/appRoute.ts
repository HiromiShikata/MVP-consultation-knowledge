import type { TermsDocumentKind } from "../../../domain/entity/TermsDocument";
import type { SignUpStep } from "../../sign-up/domain/SignUp";
import { TERMS_DOCUMENT_KIND_BY_PATH } from "../../terms-document/domain/termsDocumentCatalog";
import {
	parseConsultationListQuery,
	type ConsultationListQuery,
} from "../../consultations/domain/consultationListQuery";
import {
	parseOffsetParameter,
	parsePassageParameter,
} from "../../reference-document-detail/domain/referenceDocumentDetail";

export type TenantRoute =
	| { screen: "settingsSso"; tenantSlug: string }
	| { screen: "settingsBilling"; tenantSlug: string }
	| { screen: "settingsDataExport"; tenantSlug: string }
	| { screen: "settingsSecurity"; tenantSlug: string }
	| { screen: "settingsUsage"; tenantSlug: string }
	| { screen: "home"; tenantSlug: string }
	| {
			screen: "consultations";
			tenantSlug: string;
			query: ConsultationListQuery;
	  }
	| { screen: "questions"; tenantSlug: string }
	| { screen: "referenceDocuments"; tenantSlug: string }
	| { screen: "consultationNew"; tenantSlug: string }
	| { screen: "consultationDetail"; tenantSlug: string; consultationId: string }
	| {
			screen: "consultationConsent";
			tenantSlug: string;
			consultationId: string;
	  }
	| {
			screen: "consultationRecording";
			tenantSlug: string;
			consultationId: string;
	  }
	| {
			screen: "consultationRecordingUpload";
			tenantSlug: string;
			consultationId: string;
	  }
	| { screen: "questionDetail"; tenantSlug: string; questionId: string }
	| { screen: "referenceDocumentNew"; tenantSlug: string }
	| {
			screen: "referenceDocumentDetail";
			tenantSlug: string;
			referenceDocumentId: string;
			passage: number | null;
			offset: number | null;
	  }
	| { screen: "settingsGeneral"; tenantSlug: string }
	| { screen: "settingsOrganizations"; tenantSlug: string; q: string }
	| { screen: "settingsOrganizationNew"; tenantSlug: string }
	| {
			screen: "settingsOrganizationEdit";
			tenantSlug: string;
			organizationId: string;
	  }
	| { screen: "settingsOrganizationImport"; tenantSlug: string }
	| {
			screen: "settingsUsers";
			tenantSlug: string;
			q: string;
			organization: string;
			status: string;
	  }
	| { screen: "settingsUserNew"; tenantSlug: string }
	| { screen: "settingsUserDetail"; tenantSlug: string; userId: string }
	| { screen: "settingsUserImport"; tenantSlug: string }
	| { screen: "settingsRoles"; tenantSlug: string }
	| { screen: "settingsRoleNew"; tenantSlug: string }
	| { screen: "settingsRoleDetail"; tenantSlug: string; roleId: string }
	| {
			screen: "settingsAuditLog";
			tenantSlug: string;
			from: string;
			to: string;
			userId: string;
	  };

export type AppRoute =
	| { screen: "pricing" }
	| { screen: "signUp"; step: SignUpStep }
	| { screen: "termsDocument"; kind: TermsDocumentKind }
	| { screen: "login" }
	| { screen: "passwordReset" }
	| { screen: "invitationAccept"; token: string }
	| { screen: "account" }
	| { screen: "adminTenants" }
	| { screen: "adminTenantNew" }
	| { screen: "adminTenantDetail"; slug: string }
	| TenantRoute
	| { screen: "notFound" };

const TENANT_PATH = /^\/t\/([^/]+)(\/.*)?$/;

const segmentsOf = (path: string) =>
	path.split("/").filter((segment) => segment !== "");

const decode = (segment: string) => decodeURIComponent(segment);

function parseTenantRoute(
	tenantSlug: string,
	rest: string,
	query: URLSearchParams,
): TenantRoute | null {
	const segments = segmentsOf(rest).map(decode);
	const [first, second, third, fourth] = segments;
	if (segments.length === 0 && first === undefined) return null;
	if (first === "home" && segments.length === 1)
		return { screen: "home", tenantSlug };
	if (first === "consultations" && segments.length === 1)
		return {
			screen: "consultations",
			tenantSlug,
			query: parseConsultationListQuery(query.toString()),
		};
	if (first === "consultations" && second === "new" && segments.length === 2)
		return { screen: "consultationNew", tenantSlug };
	if (first === "consultations" && second !== undefined) {
		const consultationId = second;
		if (segments.length === 2)
			return { screen: "consultationDetail", tenantSlug, consultationId };
		if (third === "consent" && segments.length === 3)
			return { screen: "consultationConsent", tenantSlug, consultationId };
		if (third === "recording" && segments.length === 3)
			return { screen: "consultationRecording", tenantSlug, consultationId };
		if (third === "recording" && fourth === "upload" && segments.length === 4)
			return {
				screen: "consultationRecordingUpload",
				tenantSlug,
				consultationId,
			};
		return null;
	}
	if (first === "questions" && segments.length === 1)
		return { screen: "questions", tenantSlug };
	if (first === "questions" && second !== undefined && segments.length === 2)
		return { screen: "questionDetail", tenantSlug, questionId: second };
	if (first === "reference-documents" && segments.length === 1)
		return { screen: "referenceDocuments", tenantSlug };
	if (
		first === "reference-documents" &&
		second === "new" &&
		segments.length === 2
	)
		return { screen: "referenceDocumentNew", tenantSlug };
	if (
		first === "reference-documents" &&
		second !== undefined &&
		segments.length === 2
	)
		return {
			screen: "referenceDocumentDetail",
			tenantSlug,
			referenceDocumentId: second,
			passage: parsePassageParameter(query.get("passage")),
			offset: parseOffsetParameter(query.get("offset")),
		};
	if (first !== "settings" || second === undefined) return null;
	if (second === "general" && segments.length === 2)
		return { screen: "settingsGeneral", tenantSlug };
	if (second === "organizations") {
		if (segments.length === 2)
			return {
				screen: "settingsOrganizations",
				tenantSlug,
				q: query.get("q") ?? "",
			};
		if (third === "new" && segments.length === 3)
			return { screen: "settingsOrganizationNew", tenantSlug };
		if (third === "import" && segments.length === 3)
			return { screen: "settingsOrganizationImport", tenantSlug };
		if (fourth === "edit" && segments.length === 4 && third)
			return {
				screen: "settingsOrganizationEdit",
				tenantSlug,
				organizationId: third,
			};
		return null;
	}
	if (second === "users") {
		if (segments.length === 2)
			return {
				screen: "settingsUsers",
				tenantSlug,
				q: query.get("q") ?? "",
				organization: query.get("organization") ?? "",
				status: query.get("status") ?? "",
			};
		if (third === "new" && segments.length === 3)
			return { screen: "settingsUserNew", tenantSlug };
		if (third === "import" && segments.length === 3)
			return { screen: "settingsUserImport", tenantSlug };
		if (segments.length === 3 && third)
			return { screen: "settingsUserDetail", tenantSlug, userId: third };
		return null;
	}
	if (second === "roles") {
		if (segments.length === 2) return { screen: "settingsRoles", tenantSlug };
		if (third === "new" && segments.length === 3)
			return { screen: "settingsRoleNew", tenantSlug };
		if (segments.length === 3 && third)
			return { screen: "settingsRoleDetail", tenantSlug, roleId: third };
		return null;
	}
	if (second === "sso" && segments.length === 2)
		return { screen: "settingsSso", tenantSlug };
	if (second === "billing" && segments.length === 2)
		return { screen: "settingsBilling", tenantSlug };
	if (second === "data-export" && segments.length === 2)
		return { screen: "settingsDataExport", tenantSlug };
	if (second === "security" && segments.length === 2)
		return { screen: "settingsSecurity", tenantSlug };
	if (second === "usage" && segments.length === 2)
		return { screen: "settingsUsage", tenantSlug };
	if (second === "audit-log" && segments.length === 2)
		return {
			screen: "settingsAuditLog",
			tenantSlug,
			from: query.get("from") ?? "",
			to: query.get("to") ?? "",
			userId: query.get("userId") ?? "",
		};
	return null;
}

export function parseAppRoute(pathname: string, search: string): AppRoute {
	const query = new URLSearchParams(search);
	if (pathname === "/" || pathname === "/login") return { screen: "login" };
	const invitation = pathname.match(/^\/invitations\/([^/]+)$/);
	if (invitation)
		return { screen: "invitationAccept", token: decode(invitation[1]) };
	if (pathname === "/account") return { screen: "account" };
	if (pathname === "/admin/tenants") return { screen: "adminTenants" };
	if (pathname === "/admin/tenants/new") return { screen: "adminTenantNew" };
	const adminDetail = pathname.match(/^\/admin\/tenants\/([^/]+)$/);
	if (adminDetail)
		return { screen: "adminTenantDetail", slug: decode(adminDetail[1]) };
	if (pathname === "/password-reset") return { screen: "passwordReset" };
	if (pathname === "/pricing") return { screen: "pricing" };
	if (pathname === "/sign-up") return { screen: "signUp", step: "account" };
	if (pathname === "/sign-up/verify-email")
		return { screen: "signUp", step: "emailVerification" };
	if (pathname === "/sign-up/confirm")
		return { screen: "signUp", step: "confirmation" };
	if (pathname in TERMS_DOCUMENT_KIND_BY_PATH)
		return {
			screen: "termsDocument",
			kind: TERMS_DOCUMENT_KIND_BY_PATH[
				pathname as keyof typeof TERMS_DOCUMENT_KIND_BY_PATH
			],
		};
	const tenant = pathname.match(TENANT_PATH);
	if (tenant) {
		const route = parseTenantRoute(decode(tenant[1]), tenant[2] ?? "", query);
		if (route) return route;
	}
	return { screen: "notFound" };
}

export type FeatureFlags = {
	paidSignUpEnabled: boolean;
	passwordResetEnabled: boolean;
};

export type RouteGate = "show" | "loading" | "notFound";

export function isPaidOnlyRoute(route: AppRoute): boolean {
	switch (route.screen) {
		case "signUp":
		case "pricing":
		case "termsDocument":
		case "settingsSso":
		case "settingsBilling":
		case "settingsDataExport":
		case "settingsUsage":
			return true;
		default:
			return false;
	}
}

export function isSecurityOrPaidRoute(route: AppRoute): boolean {
	return route.screen === "settingsSecurity";
}

export function isContractExemptRoute(route: AppRoute): boolean {
	return (
		route.screen === "account" ||
		route.screen === "settingsBilling" ||
		route.screen === "settingsDataExport"
	);
}

// The feature flags are read from AuthConfigProvider; null means not loaded yet.
export function routeGateOf(
	route: AppRoute,
	flags: FeatureFlags | null,
): RouteGate {
	if (route.screen === "passwordReset") {
		if (flags === null) return "loading";
		return flags.passwordResetEnabled ? "show" : "notFound";
	}
	const paid = isPaidOnlyRoute(route);
	const passwordOrPaid = isSecurityOrPaidRoute(route);
	if (!paid && !passwordOrPaid) return "show";
	if (flags === null) return "loading";
	if (paid) return flags.paidSignUpEnabled ? "show" : "notFound";
	return flags.paidSignUpEnabled || flags.passwordResetEnabled
		? "show"
		: "notFound";
}

import { useEffect, useState, type ReactNode } from "react";
import { productName } from "../../domain/productName";
import AppShellLayout from "./adapter/presentation/AppShellLayout";
import {
	useSessionRead,
	type Session,
} from "./adapter/repository/useSessionRead";
import { isContractExemptRoute, type AppRoute } from "./domain/appRoute";
import { CONTRACT_NOT_ACTIVE_EVENT } from "../../adapter/repository/http/contractNotActive";
import { SESSION_CHANGED_EVENT } from "./domain/sessionChanged";
import ContractStoppedRoute from "./ContractStoppedRoute";
import { useAuthConfig } from "../../components/ui/paidSignUpFlag";
import {
	shellNavigationItems,
	type ShellNavigationKey,
} from "./domain/shellNavigation";
import {
	settingsTabAllowed,
	settingsTabItems,
	type SettingsTabKey,
} from "./domain/settingsTabs";
import { Alert, Button, PageHeading } from "../../components/ui";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { SettingsTabs } from "../../components/ui/SettingsTabs";
import { apiRequest } from "../../adapter/repository/http/apiRequest";
import AccountPage from "../account";
import AdminTenantDetailPage from "../admin-tenant-detail";
import AdminTenantsPage from "../admin-tenants";
import ConsultationsPage from "../consultations";
import ConsultationConsentPage from "../consultation-consent";
import ConsultationDetailPage from "../consultation-detail";
import ConsultationNewPage from "../consultation-new";
import ConsultationRecordingPage from "../consultation-recording";
import ConsultationRecordingUploadPage from "../consultation-recording-upload";
import HomePage from "../home";
import QuestionDetailPage from "../question-detail";
import QuestionsPage from "../questions";
import ReferenceDocumentDetailPage from "../reference-document-detail";
import ReferenceDocumentNewPage from "../reference-document-new";
import ReferenceDocumentsPage from "../reference-documents";
import SettingsAuditLogPage from "../settings-audit-log";
import SettingsBillingPage from "../settings-billing";
import SettingsDataExportPage from "../settings-data-export";
import SettingsSecurityPage from "../settings-security";
import SettingsUsagePage from "../settings-usage";
import SettingsOrganizationsPage from "../settings-organizations";
import SettingsRoleDetailPage from "../settings-role-detail";
import SettingsSsoPage from "../settings-sso";
import SettingsRolesPage from "../settings-roles";
import SettingsTenantPage from "../settings-tenant";
import SettingsUserDetailPage from "../settings-user-detail";
import SettingsUsersPage from "../settings-users";

export type AppShellPageProps = {
	route: AppRoute;
};

export function shellNavigationKeyOf(
	route: AppRoute,
): ShellNavigationKey | null {
	switch (route.screen) {
		case "home":
			return "home";
		case "consultations":
		case "consultationNew":
		case "consultationDetail":
		case "consultationConsent":
		case "consultationRecording":
		case "consultationRecordingUpload":
			return "consultations";
		case "questions":
		case "questionDetail":
			return "questions";
		case "referenceDocuments":
		case "referenceDocumentNew":
		case "referenceDocumentDetail":
			return "referenceDocuments";
		case "adminTenants":
		case "adminTenantNew":
		case "adminTenantDetail":
			return "tenants";
		case "settingsGeneral":
		case "settingsOrganizations":
		case "settingsOrganizationNew":
		case "settingsOrganizationEdit":
		case "settingsOrganizationImport":
		case "settingsUsers":
		case "settingsUserNew":
		case "settingsUserDetail":
		case "settingsUserImport":
		case "settingsRoles":
		case "settingsRoleNew":
		case "settingsRoleDetail":
		case "settingsAuditLog":
			return "settings";
		case "settingsSso":
		case "settingsBilling":
		case "settingsDataExport":
		case "settingsSecurity":
		case "settingsUsage":
			return "settings";
		default:
			return null;
	}
}

export function settingsTabKeyOf(route: AppRoute): SettingsTabKey | null {
	switch (route.screen) {
		case "settingsGeneral":
			return "general";
		case "settingsOrganizations":
		case "settingsOrganizationNew":
		case "settingsOrganizationEdit":
		case "settingsOrganizationImport":
			return "organizations";
		case "settingsUsers":
		case "settingsUserNew":
		case "settingsUserDetail":
		case "settingsUserImport":
			return "users";
		case "settingsRoles":
		case "settingsRoleNew":
		case "settingsRoleDetail":
			return "roles";
		case "settingsAuditLog":
			return "auditLog";
		case "settingsSso":
			return "sso";
		case "settingsBilling":
			return "billing";
		case "settingsDataExport":
			return "dataExport";
		case "settingsSecurity":
			return "security";
		case "settingsUsage":
			return "usage";
		case "account":
			return "account";
		default:
			return null;
	}
}

export default function AppShellPage({ route }: AppShellPageProps) {
	const state = useSessionRead();
	const anonymous = state.status === "anonymous";
	useEffect(() => {
		if (anonymous) location.href = "/login";
	}, [anonymous]);
	const config = useAuthConfig();
	const flags = {
		paidSignUpEnabled: config?.paidSignUpEnabled === true,
		passwordResetEnabled: config?.passwordResetEnabled === true,
	};
	const [contractStopped, setContractStopped] = useState(false);
	useEffect(() => {
		const stop = () => setContractStopped(true);
		const resume = () => setContractStopped(false);
		window.addEventListener(CONTRACT_NOT_ACTIVE_EVENT, stop);
		window.addEventListener(SESSION_CHANGED_EVENT, resume);
		return () => {
			window.removeEventListener(CONTRACT_NOT_ACTIVE_EVENT, stop);
			window.removeEventListener(SESSION_CHANGED_EVENT, resume);
		};
	}, []);
	if (state.status === "loading") return <p>読み込み中</p>;
	if (state.status === "anonymous") return null;
	const session = state.session;
	const settingsKey = settingsTabKeyOf(route);
	return (
		<AppShellLayout
			productName={productName}
			tenantName={session.tenantName}
			userName={session.name}
			navigationItems={shellNavigationItems({
				tenantSlug: session.tenantSlug,
				permissions: session.permissions,
				isSuperAdmin: session.isSuperAdmin,
				flags,
			})}
			currentKey={shellNavigationKeyOf(route)}
			onLogout={async () => {
				await apiRequest("/logout", { method: "POST" });
			}}
		>
			{settingsKey !== null && (
				<SettingsTabs
					items={settingsTabItems({
						tenantSlug: session.tenantSlug,
						permissions: session.permissions,
						flags,
						current: settingsKey,
					})}
				/>
			)}
			{contractStopped && !isContractExemptRoute(route) ? (
				<ContractStoppedRoute
					tenantName={session.tenantName}
					tenantSlug={session.tenantSlug}
					permissions={session.permissions}
					billingHref={`/t/${session.tenantSlug}/settings/billing`}
				/>
			) : settingsKey === null ||
				settingsTabAllowed(settingsKey, session.permissions) ? (
				<RouteContent route={route} session={session} />
			) : (
				<Alert>この画面を見る権限がありません</Alert>
			)}
		</AppShellLayout>
	);
}

function RouteContent({
	route,
	session,
}: {
	route: AppRoute;
	session: Session;
}): ReactNode {
	const tenantSlug = session.tenantSlug;
	switch (route.screen) {
		case "account":
			return <AccountPage />;
		case "adminTenants":
			return <AdminTenantsPage mode="list" />;
		case "adminTenantNew":
			return <AdminTenantsPage mode="new" />;
		case "adminTenantDetail":
			return <AdminTenantDetailPage slug={route.slug} />;
		case "home":
			return <HomePage tenantSlug={tenantSlug} />;
		case "consultations":
			return (
				<ConsultationsPage
					tenantSlug={tenantSlug}
					query={route.query}
					canRecord={session.permissions.includes("recordConsultation")}
				/>
			);
		case "questions":
			return <QuestionsPage tenantSlug={route.tenantSlug} />;
		case "referenceDocuments":
			return (
				<ReferenceDocumentsPage
					tenantSlug={tenantSlug}
					permissions={session.permissions}
				/>
			);
		case "consultationNew":
			return <ConsultationNewPage tenantSlug={tenantSlug} />;
		case "consultationDetail":
			return <ConsultationDetailPage consultationId={route.consultationId} />;
		case "consultationConsent":
			return (
				<ConsultationConsentPage
					tenantSlug={tenantSlug}
					consultationId={route.consultationId}
				/>
			);
		case "consultationRecording":
			return (
				<ConsultationRecordingPage consultationId={route.consultationId} />
			);
		case "consultationRecordingUpload":
			return (
				<ConsultationRecordingUploadPage
					consultationId={route.consultationId}
				/>
			);
		case "questionDetail":
			return (
				<QuestionDetailPage
					tenantSlug={route.tenantSlug}
					questionId={route.questionId}
				/>
			);
		case "referenceDocumentDetail":
			return (
				<ReferenceDocumentDetailPage
					tenantSlug={tenantSlug}
					permissions={session.permissions}
					referenceDocumentId={route.referenceDocumentId}
					passage={route.passage}
					offset={route.offset}
				/>
			);
		case "referenceDocumentNew":
			return (
				<ReferenceDocumentNewPage
					tenantSlug={tenantSlug}
					permissions={session.permissions}
				/>
			);
		case "settingsGeneral":
			return <SettingsTenantPage />;
		case "settingsOrganizations":
			return (
				<SettingsOrganizationsPage
					tenantSlug={tenantSlug}
					view={{ screen: "list", q: route.q }}
				/>
			);
		case "settingsOrganizationNew":
			return (
				<SettingsOrganizationsPage
					tenantSlug={tenantSlug}
					view={{ screen: "new" }}
				/>
			);
		case "settingsOrganizationEdit":
			return (
				<SettingsOrganizationsPage
					tenantSlug={tenantSlug}
					view={{ screen: "edit", organizationId: route.organizationId }}
				/>
			);
		case "settingsOrganizationImport":
			return (
				<SettingsOrganizationsPage
					tenantSlug={tenantSlug}
					view={{ screen: "import" }}
				/>
			);
		case "settingsUsers":
			return (
				<SettingsUsersPage
					tenantSlug={tenantSlug}
					view={{
						screen: "list",
						q: route.q,
						organization: route.organization,
						status: route.status,
					}}
				/>
			);
		case "settingsUserNew":
			return (
				<SettingsUsersPage tenantSlug={tenantSlug} view={{ screen: "new" }} />
			);
		case "settingsUserImport":
			return (
				<SettingsUsersPage
					tenantSlug={tenantSlug}
					view={{ screen: "import" }}
				/>
			);
		case "settingsUserDetail":
			return (
				<SettingsUserDetailPage tenantSlug={tenantSlug} userId={route.userId} />
			);
		case "settingsRoles":
			return (
				<SettingsRolesPage tenantSlug={tenantSlug} view={{ screen: "list" }} />
			);
		case "settingsRoleNew":
			return (
				<SettingsRolesPage tenantSlug={tenantSlug} view={{ screen: "new" }} />
			);
		case "settingsRoleDetail":
			return (
				<SettingsRoleDetailPage tenantSlug={tenantSlug} roleId={route.roleId} />
			);
		case "settingsAuditLog":
			return (
				<SettingsAuditLogPage
					tenantSlug={tenantSlug}
					from={route.from}
					to={route.to}
					userId={route.userId}
				/>
			);
		case "notFound":
			return (
				<>
					<PageHeading title="ページが見つかりません" />
					<Button
						type="button"
						onClick={() => navigateInApp(`/t/${tenantSlug}/home`)}
					>
						ホームへ戻る
					</Button>
				</>
			);
		case "pricing":
		case "signUp":
		case "termsDocument":
			return <p>ページが見つかりません</p>;
		case "settingsSso":
			return <SettingsSsoPage />;
		case "settingsBilling":
			return <SettingsBillingPage tenantSlug={tenantSlug} />;
		case "settingsDataExport":
			return <SettingsDataExportPage />;
		case "settingsSecurity":
			return <SettingsSecurityPage />;
		case "settingsUsage":
			return <SettingsUsagePage />;
		case "login":
		case "passwordReset":
		case "invitationAccept":
			return <p>ページが見つかりません</p>;
	}
}

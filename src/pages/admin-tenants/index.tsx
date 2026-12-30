import { useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, Button, PageHeading } from "../../components/ui";
import InvitationLinkPanel from "../settings-users/adapter/presentation/InvitationLinkPanel";
import TenantCreateForm from "./adapter/presentation/TenantCreateForm";
import TenantListTable from "./adapter/presentation/TenantListTable";
import {
	createAdminTenant,
	useAdminTenants,
} from "./adapter/repository/useAdminTenants";

export type AdminTenantsPageProps = { mode: "list" | "new" };

export default function AdminTenantsPage({ mode }: AdminTenantsPageProps) {
	const { tenants, loadError, reload } = useAdminTenants();
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [invitationPath, setInvitationPath] = useState<string | null>(null);
	if (loadError) return <Alert>テナントを読み込めませんでした</Alert>;
	if (tenants === null) return <p>読み込み中</p>;
	if (mode === "list")
		return (
			<>
				<PageHeading
					title="テナント管理"
					badge={
						<Button
							type="button"
							onClick={() => navigateInApp("/admin/tenants/new")}
						>
							テナントを登録
						</Button>
					}
				/>
				<TenantListTable tenants={tenants} />
			</>
		);
	return (
		<>
			<PageHeading title="テナントを登録" />
			{invitationPath === null ? (
				<TenantCreateForm
					busy={busy}
					errorMessage={errorMessage}
					onSubmit={(input) => {
						setBusy(true);
						setErrorMessage(null);
						createAdminTenant(input)
							.then((result) => {
								reload();
								setInvitationPath(result.invitationPath);
							})
							.catch(() => setErrorMessage("テナントを登録できませんでした"))
							.finally(() => setBusy(false));
					}}
				/>
			) : (
				<InvitationLinkPanel
					label="オーナーの招待リンク"
					url={`${location.origin}${invitationPath}`}
				/>
			)}
		</>
	);
}

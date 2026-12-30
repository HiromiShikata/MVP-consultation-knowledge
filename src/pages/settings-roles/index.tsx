import { useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, Button, PageHeading, SectionCard } from "../../components/ui";
import { useSessionRead } from "../app-shell/adapter/repository/useSessionRead";
import { useOrganizations } from "../settings-organizations/adapter/repository/useOrganizations";
import RoleForm from "./adapter/presentation/RoleForm";
import RoleListTable from "./adapter/presentation/RoleListTable";
import { createRole, useRoles } from "./adapter/repository/useRoles";
import type { RoleInput } from "./domain/role";
import { splitRolesByFixed, visibleRoles } from "./domain/role";

export type SettingsRolesView = { screen: "list" } | { screen: "new" };

export type SettingsRolesPageProps = {
	tenantSlug: string;
	view: SettingsRolesView;
};

export default function SettingsRolesPage({
	tenantSlug,
	view,
}: SettingsRolesPageProps) {
	const { roles, loadError, reload } = useRoles();
	const { organizations } = useOrganizations();
	const session = useSessionRead();
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	if (loadError) return <Alert>ロールを読み込めませんでした</Alert>;
	if (roles === null || session.status !== "signedIn") return <p>読み込み中</p>;
	const listedRoles = visibleRoles(roles, {
		viewerIsSuperAdmin: session.session.isSuperAdmin,
	});
	const base = `/t/${tenantSlug}/settings/roles`;
	if (view.screen === "list")
		return (
			<>
				<PageHeading title="ロール" />
				<div className="row">
					<Button type="button" onClick={() => navigateInApp(`${base}/new`)}>
						ロールを登録
					</Button>
				</div>
				<SectionCard title="固定ロール">
					<RoleListTable
						roles={splitRolesByFixed(listedRoles).fixedRoles}
						tenantSlug={tenantSlug}
					/>
				</SectionCard>
				<SectionCard title="カスタムロール">
					<RoleListTable
						roles={splitRolesByFixed(listedRoles).customRoles}
						tenantSlug={tenantSlug}
					/>
				</SectionCard>
			</>
		);
	const save = (input: RoleInput) => {
		setBusy(true);
		setErrorMessage(null);
		createRole(input)
			.then(() => {
				reload();
				navigateInApp(base);
			})
			.catch(() => setErrorMessage("ロールを登録できませんでした"))
			.finally(() => setBusy(false));
	};
	return (
		<>
			<PageHeading title="ロールを登録" />
			<RoleForm
				initial={null}
				organizations={organizations ?? []}
				readOnly={false}
				busy={busy}
				errorMessage={errorMessage}
				submitLabel="ロールを保存"
				onSubmit={save}
			/>
		</>
	);
}

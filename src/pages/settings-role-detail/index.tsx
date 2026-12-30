import { useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, PageHeading } from "../../components/ui";
import { useOrganizations } from "../settings-organizations/adapter/repository/useOrganizations";
import RoleForm from "../settings-roles/adapter/presentation/RoleForm";
import {
	deleteRole,
	updateRole,
	useRoles,
} from "../settings-roles/adapter/repository/useRoles";
import { roleDisplayName, type RoleInput } from "../settings-roles/domain/role";

export type SettingsRoleDetailPageProps = {
	tenantSlug: string;
	roleId: string;
};

export default function SettingsRoleDetailPage({
	tenantSlug,
	roleId,
}: SettingsRoleDetailPageProps) {
	const { roles, loadError, reload } = useRoles();
	const { organizations } = useOrganizations();
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	if (loadError) return <Alert>ロールを読み込めませんでした</Alert>;
	if (roles === null) return <p>読み込み中</p>;
	const role = roles.find((row) => row.id === roleId);
	if (!role) return <Alert>ロールが見つかりません</Alert>;
	const listPath = `/t/${tenantSlug}/settings/roles`;
	const fixed = role.fixed !== null;
	const save = (input: RoleInput) => {
		setBusy(true);
		setErrorMessage(null);
		updateRole(role.id, input)
			.then(() => {
				reload();
				navigateInApp(listPath);
			})
			.catch(() => setErrorMessage("ロールを保存できませんでした"))
			.finally(() => setBusy(false));
	};
	const remove = () => {
		setBusy(true);
		setErrorMessage(null);
		deleteRole(role.id)
			.then(() => {
				reload();
				navigateInApp(listPath);
			})
			.catch(() => setErrorMessage("ロールを削除できませんでした"))
			.finally(() => setBusy(false));
	};
	return (
		<>
			<PageHeading title={roleDisplayName(role)} />
			<RoleForm
				key={role.id}
				initial={{
					name: roleDisplayName(role),
					permissions: role.permissions,
					viewScope: role.viewScope,
				}}
				organizations={organizations ?? []}
				readOnly={fixed}
				busy={busy}
				errorMessage={errorMessage}
				submitLabel="保存"
				onSubmit={save}
				onDelete={remove}
			/>
		</>
	);
}

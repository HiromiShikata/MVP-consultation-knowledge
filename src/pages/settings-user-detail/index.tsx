import { useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, Button, PageHeading } from "../../components/ui";
import UserForm from "../settings-users/adapter/presentation/UserForm";
import {
	updateUser,
	updateUserGrants,
	updateUserStatus,
	useUser,
} from "../settings-users/adapter/repository/useUsers";
import { useOrganizations } from "../settings-organizations/adapter/repository/useOrganizations";
import { useRoles } from "../settings-roles/adapter/repository/useRoles";
import {
	assignableRoles,
	roleDisplayName,
} from "../settings-roles/domain/role";
import {
	nextStatusFor,
	USER_STATUS_LABELS,
	type UserInput,
} from "../settings-users/domain/user";

export type SettingsUserDetailPageProps = {
	tenantSlug: string;
	userId: string;
};

export default function SettingsUserDetailPage({
	tenantSlug,
	userId,
}: SettingsUserDetailPageProps) {
	const user = useUser(userId);
	const organizations = useOrganizations();
	const roles = useRoles();
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	if (user.loadError || organizations.loadError || roles.loadError)
		return <Alert>利用者を読み込めませんでした</Alert>;
	if (!user.user || !organizations.organizations || !roles.roles)
		return <p>読み込み中</p>;
	const current = user.user;
	const listPath = `/t/${tenantSlug}/settings/users`;
	const run = (
		action: Promise<unknown>,
		failureMessage: string,
		done: () => void,
	) => {
		setBusy(true);
		setErrorMessage(null);
		action
			.then(() => {
				user.reload();
				done();
			})
			.catch(() => setErrorMessage(failureMessage))
			.finally(() => setBusy(false));
	};
	const save = (input: UserInput) =>
		run(
			updateUser(current.id, {
				name: input.name,
				email: input.email,
				organizationId: input.organizationId,
				position: input.position,
				experienceStartYear: input.experienceStartYear,
			}).then(() => updateUserGrants(current.id, input.roleIds)),
			"利用者を保存できませんでした",
			() => navigateInApp(listPath),
		);
	return (
		<>
			<PageHeading title={current.name} />
			<p>状態: {USER_STATUS_LABELS[current.status]}</p>
			<div className="page-actions">
				<Button
					type="button"
					variant="secondary"
					disabled={busy}
					onClick={() =>
						run(
							updateUserStatus(current.id, nextStatusFor(current.status)),
							"状態を変更できませんでした",
							() => undefined,
						)
					}
				>
					{current.status === "suspended" ? "再開する" : "停止する"}
				</Button>
			</div>
			<UserForm
				key={current.id}
				initial={{
					name: current.name,
					email: current.email,
					organizationId: current.organizationId ?? "",
					position: current.position,
					experienceStartYear: current.experienceStartYear,
					roleIds: current.roleIds,
				}}
				organizations={organizations.organizations}
				roles={assignableRoles(roles.roles).map((role) => ({
					id: role.id,
					name: roleDisplayName(role),
				}))}
				busy={busy}
				errorMessage={errorMessage}
				submitLabel="保存"
				emailEditable
				onSubmit={save}
			/>
		</>
	);
}

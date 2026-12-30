import { useState } from "react";
import { formatMonthDayTime } from "../../adapter/presentation/formatJapaneseDate";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, Button, Input, PageHeading, Select } from "../../components/ui";
import { useOrganizations } from "../settings-organizations/adapter/repository/useOrganizations";
import { useRoles } from "../settings-roles/adapter/repository/useRoles";
import {
	assignableRoles,
	roleDisplayName,
	type RoleSummary,
} from "../settings-roles/domain/role";
import InvitationLinkPanel from "./adapter/presentation/InvitationLinkPanel";
import UserCsvImportForm from "./adapter/presentation/UserCsvImportForm";
import UserForm from "./adapter/presentation/UserForm";
import UserListTable, {
	type UserListRow,
} from "./adapter/presentation/UserListTable";
import {
	createUser,
	csvLineErrorsOf,
	importUserCsv,
	useUsers,
	type CsvLineError,
	type UserCsvResult,
} from "./adapter/repository/useUsers";
import {
	filterUsers,
	invitationUrl,
	lastUsedLabelOf,
	type UserInput,
	type UserSummary,
} from "./domain/user";

export type SettingsUsersView =
	| { screen: "list"; q: string; organization: string; status: string }
	| { screen: "new" }
	| { screen: "import" };

export type SettingsUsersPageProps = {
	tenantSlug: string;
	view: SettingsUsersView;
};

export default function SettingsUsersPage({
	tenantSlug,
	view,
}: SettingsUsersPageProps) {
	const users = useUsers();
	const organizations = useOrganizations();
	const roles = useRoles();
	if (users.loadError || organizations.loadError || roles.loadError)
		return <Alert>利用者を読み込めませんでした</Alert>;
	if (!users.users || !organizations.organizations || !roles.roles)
		return <p>読み込み中</p>;
	const base = `/t/${tenantSlug}/settings/users`;
	if (view.screen === "import")
		return (
			<UsersImport base={base} origin={location.origin} onDone={users.reload} />
		);
	if (view.screen === "new")
		return (
			<UsersNew
				base={base}
				origin={location.origin}
				organizations={organizations.organizations}
				roles={roleLabelsOf(assignableRoles(roles.roles))}
				onCreated={users.reload}
			/>
		);
	return (
		<UsersList
			tenantSlug={tenantSlug}
			users={users.users}
			organizations={organizations.organizations}
			roles={roleLabelsOf(roles.roles)}
			initialQuery={view.q}
			initialOrganization={view.organization}
			initialStatus={view.status}
		/>
	);
}

function UsersList({
	tenantSlug,
	users,
	organizations,
	roles,
	initialQuery,
	initialOrganization,
	initialStatus,
}: {
	tenantSlug: string;
	users: UserSummary[];
	organizations: Array<{ id: string; name: string }>;
	roles: Array<{ id: string; name: string }>;
	initialQuery: string;
	initialOrganization: string;
	initialStatus: string;
}) {
	const [query, setQuery] = useState(initialQuery);
	const [organization, setOrganization] = useState(initialOrganization);
	const [status, setStatus] = useState(initialStatus);
	const base = `/t/${tenantSlug}/settings/users`;
	const rows: UserListRow[] = filterUsers(users, {
		query,
		organizationId: organization,
		status:
			status === "active" || status === "suspended" || status === "invited"
				? status
				: "",
	}).map((user) => ({
		id: user.id,
		name: user.name,
		email: user.email,
		organizationName:
			organizations.find((item) => item.id === user.organizationId)?.name ?? "",
		roleNames: user.roleIds.map(
			(roleId) => roles.find((role) => role.id === roleId)?.name ?? "",
		),
		status: user.status,
		lastUsedLabel: lastUsedLabelOf(user, formatMonthDayTime),
	}));
	const writeUrl = (
		nextQuery: string,
		nextOrganization: string,
		nextStatus: string,
	) =>
		history.replaceState(
			null,
			"",
			`${base}?q=${encodeURIComponent(nextQuery)}&organization=${encodeURIComponent(nextOrganization)}&status=${encodeURIComponent(nextStatus)}`,
		);
	return (
		<>
			<PageHeading title="利用者" />
			<div className="row">
				<Input
					aria-label="氏名かメールで検索"
					placeholder="氏名かメールで検索"
					value={query}
					onChange={(event) => {
						setQuery(event.target.value);
						writeUrl(event.target.value, organization, status);
					}}
				/>
				<Select
					aria-label="所属組織で絞り込む"
					value={organization}
					onChange={(event) => {
						setOrganization(event.target.value);
						writeUrl(query, event.target.value, status);
					}}
				>
					<option value="">すべての組織</option>
					{organizations.map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
						</option>
					))}
				</Select>
				<Select
					aria-label="状態で絞り込む"
					value={status}
					onChange={(event) => {
						setStatus(event.target.value);
						writeUrl(query, organization, event.target.value);
					}}
				>
					<option value="">すべての状態</option>
					<option value="active">有効</option>
					<option value="invited">招待中</option>
					<option value="suspended">停止</option>
				</Select>
				<Button type="button" onClick={() => navigateInApp(`${base}/new`)}>
					利用者を登録
				</Button>
				<Button
					type="button"
					variant="secondary"
					onClick={() => navigateInApp(`${base}/import`)}
				>
					一括登録
				</Button>
			</div>
			<UserListTable rows={rows} tenantSlug={tenantSlug} />
		</>
	);
}

function UsersNew({
	base,
	origin,
	organizations,
	roles,
	onCreated,
}: {
	base: string;
	origin: string;
	organizations: Array<{ id: string; name: string }>;
	roles: Array<{ id: string; name: string }>;
	onCreated: () => void;
}) {
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [invitationPath, setInvitationPath] = useState<string | null>(null);
	if (invitationPath !== null)
		return (
			<>
				<PageHeading title="招待リンク" />
				<InvitationLinkPanel
					label="招待リンク"
					url={invitationUrl(origin, invitationPath)}
				/>
				<Button
					type="button"
					variant="secondary"
					onClick={() => navigateInApp(base)}
				>
					利用者一覧へ戻る
				</Button>
			</>
		);
	return (
		<>
			<PageHeading title="利用者を登録" />
			<UserForm
				initial={null}
				organizations={organizations}
				roles={roles}
				busy={busy}
				errorMessage={errorMessage}
				submitLabel="招待を発行"
				emailEditable
				onSubmit={(input: UserInput) => {
					setBusy(true);
					setErrorMessage(null);
					createUser(input)
						.then((result) => {
							onCreated();
							setInvitationPath(result.invitationPath);
						})
						.catch(() => setErrorMessage("利用者を登録できませんでした"))
						.finally(() => setBusy(false));
				}}
			/>
		</>
	);
}

function UsersImport({
	base,
	origin,
	onDone,
}: {
	base: string;
	origin: string;
	onDone: () => void;
}) {
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [lineErrors, setLineErrors] = useState<CsvLineError[]>([]);
	const [result, setResult] = useState<UserCsvResult | null>(null);
	return (
		<>
			<PageHeading title="利用者の一括登録" />
			<UserCsvImportForm
				busy={busy}
				errorMessage={errorMessage}
				lineErrors={lineErrors}
				result={result}
				invitationUrlOf={(path) => invitationUrl(origin, path)}
				onSubmit={(csvText) => {
					setBusy(true);
					setErrorMessage(null);
					setLineErrors([]);
					importUserCsv(csvText)
						.then((response) => {
							setResult(response);
							onDone();
						})
						.catch((failure: unknown) => {
							const errors = csvLineErrorsOf(failure);
							if (errors) setLineErrors(errors);
							else setErrorMessage("CSV を登録できませんでした");
						})
						.finally(() => setBusy(false));
				}}
			/>
			<div className="page-actions">
				<Button
					type="button"
					variant="secondary"
					onClick={() => navigateInApp(base)}
				>
					利用者一覧へ戻る
				</Button>
			</div>
		</>
	);
}

function roleLabelsOf(
	roles: readonly RoleSummary[],
): Array<{ id: string; name: string }> {
	return roles.map((role) => ({ id: role.id, name: roleDisplayName(role) }));
}

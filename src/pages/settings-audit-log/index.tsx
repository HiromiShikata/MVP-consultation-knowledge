import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, Button, Input, PageHeading } from "../../components/ui";
import { useOrganizations } from "../settings-organizations/adapter/repository/useOrganizations";
import { useRoles } from "../settings-roles/adapter/repository/useRoles";
import { useUsers } from "../settings-users/adapter/repository/useUsers";
import AuditLogTable from "./adapter/presentation/AuditLogTable";
import { useAuditLogs } from "./adapter/repository/useAuditLogs";

export type SettingsAuditLogPageProps = {
	tenantSlug: string;
	from: string;
	to: string;
	userId: string;
};

export default function SettingsAuditLogPage({
	tenantSlug,
	from,
	to,
	userId,
}: SettingsAuditLogPageProps) {
	const logs = useAuditLogs({ from, to, userId });
	const users = useUsers();
	const roles = useRoles();
	const { organizations } = useOrganizations();
	const base = `/t/${tenantSlug}/settings/audit-log`;
	const filterTo = (next: { from: string; to: string; userId: string }) => {
		const params = new URLSearchParams();
		if (next.from !== "") params.set("from", next.from);
		if (next.to !== "") params.set("to", next.to);
		if (next.userId !== "") params.set("userId", next.userId);
		const query = params.toString();
		navigateInApp(query === "" ? base : `${base}?${query}`);
	};
	return (
		<>
			<PageHeading title="監査ログ" />
			<div className="row">
				<Input
					type="date"
					aria-label="開始日"
					value={from}
					onChange={(event) =>
						filterTo({ from: event.target.value, to, userId })
					}
				/>
				<Input
					type="date"
					aria-label="終了日"
					value={to}
					onChange={(event) =>
						filterTo({ from, to: event.target.value, userId })
					}
				/>
				<select
					aria-label="利用者で絞り込む"
					className="ui-select"
					value={userId}
					onChange={(event) =>
						filterTo({ from, to, userId: event.target.value })
					}
				>
					<option value="">すべての利用者</option>
					{(users.users ?? []).map((user) => (
						<option key={user.id} value={user.id}>
							{user.name}
						</option>
					))}
				</select>
			</div>
			{logs.loadError && <Alert>監査ログを読み込めませんでした</Alert>}
			{logs.loading && logs.items.length === 0 ? (
				<p>読み込み中</p>
			) : (
				<AuditLogTable
					items={logs.items}
					nameSources={{
						users: users.users,
						roles: roles.roles,
						organizations,
					}}
				/>
			)}
			{logs.nextCursor !== null && (
				<Button
					type="button"
					variant="secondary"
					disabled={logs.loading}
					onClick={logs.loadMore}
				>
					さらに読む
				</Button>
			)}
		</>
	);
}

import { Badge, SectionCard } from "../../../../components/ui";
import "../../../../components/ui/responsive-table.css";
import type { UserStatus } from "../../domain/user";
import { USER_STATUS_LABELS } from "../../domain/user";

export type UserListRow = {
	id: string;
	name: string;
	email: string;
	organizationName: string;
	roleNames: string[];
	status: UserStatus;
	lastUsedLabel: string;
};

export type UserListTableProps = {
	rows: readonly UserListRow[];
	tenantSlug: string;
};

const STATUS_TONES: Record<UserStatus, "success" | "neutral" | "danger"> = {
	active: "success",
	invited: "neutral",
	suspended: "danger",
};

export default function UserListTable({
	rows,
	tenantSlug,
}: UserListTableProps) {
	return (
		<SectionCard title={`${rows.length}名`}>
			<table className="ui-table responsive-table">
				<thead>
					<tr>
						<th scope="col">氏名</th>
						<th scope="col">ロール</th>
						<th scope="col">所属組織</th>
						<th scope="col">状態</th>
						<th scope="col">最終利用</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<tr key={row.id}>
							<td data-label="氏名">
								<a
									href={`/t/${tenantSlug}/settings/users/${encodeURIComponent(row.id)}`}
								>
									{row.name}
								</a>
							</td>
							<td data-label="ロール">{row.roleNames.join("、")}</td>
							<td data-label="所属組織">{row.organizationName}</td>
							<td data-label="状態">
								<Badge tone={STATUS_TONES[row.status]}>
									{USER_STATUS_LABELS[row.status]}
								</Badge>
							</td>
							<td data-label="最終利用">{row.lastUsedLabel}</td>
						</tr>
					))}
				</tbody>
			</table>
		</SectionCard>
	);
}

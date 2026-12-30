import type { RoleSummary } from "../../domain/role";
import { roleDisplayName, viewScopeLabel } from "../../domain/role";
import "../../../../components/ui/responsive-table.css";

export type RoleListTableProps = {
	roles: readonly RoleSummary[];
	tenantSlug: string;
};

export default function RoleListTable({
	roles,
	tenantSlug,
}: RoleListTableProps) {
	return (
		<table className="ui-table responsive-table">
			<thead>
				<tr>
					<th scope="col">ロール</th>
					<th scope="col">種類</th>
					<th scope="col">権限</th>
					<th scope="col">見られる範囲</th>
					<th scope="col">
						<span className="visually-hidden">操作</span>
					</th>
				</tr>
			</thead>
			<tbody>
				{roles.map((role) => (
					<tr key={role.id}>
						<td data-label="ロール">{roleDisplayName(role)}</td>
						<td data-label="種類">
							{role.fixed === null ? "カスタム" : "固定"}
						</td>
						<td data-label="権限">{role.permissions.length}</td>
						<td data-label="見られる範囲">{viewScopeLabel(role.viewScope)}</td>
						<td>
							<a
								href={`/t/${tenantSlug}/settings/roles/${encodeURIComponent(role.id)}`}
							>
								開く
							</a>
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

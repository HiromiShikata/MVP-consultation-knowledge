import type { AdminTenant } from "../../domain/tenant";
import { TENANT_STATUS_LABELS } from "../../domain/tenant";

export default function TenantListTable({
	tenants,
}: {
	tenants: readonly AdminTenant[];
}) {
	return (
		<table className="ui-table">
			<thead>
				<tr>
					<th scope="col">会社名</th>
					<th scope="col">URL 名</th>
					<th scope="col">状態</th>
					<th scope="col">
						<span className="visually-hidden">操作</span>
					</th>
				</tr>
			</thead>
			<tbody>
				{tenants.map((tenant) => (
					<tr key={tenant.id}>
						<td>{tenant.companyName}</td>
						<td>{tenant.slug}</td>
						<td>{TENANT_STATUS_LABELS[tenant.status]}</td>
						<td>
							<a href={`/admin/tenants/${encodeURIComponent(tenant.slug)}`}>
								開く
							</a>
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

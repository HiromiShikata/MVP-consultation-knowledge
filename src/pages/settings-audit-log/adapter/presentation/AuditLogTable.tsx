import { formatJapaneseDateTime } from "../../../../adapter/presentation/formatJapaneseDate";
import "../../../../components/ui/responsive-table.css";
import type {
	AuditLogItem,
	AuditNameSources,
} from "../../domain/auditLogAction";
import {
	auditActionLabel,
	auditTargetName,
	auditTargetTypeLabel,
	auditUserName,
} from "../../domain/auditLogAction";

export type AuditLogTableProps = {
	items: readonly AuditLogItem[];
	nameSources: AuditNameSources;
};

export default function AuditLogTable({
	items,
	nameSources,
}: AuditLogTableProps) {
	if (items.length === 0) return <p>該当する監査ログはありません</p>;
	return (
		<table className="ui-table responsive-table">
			<thead>
				<tr>
					<th scope="col">日時</th>
					<th scope="col">利用者</th>
					<th scope="col">操作</th>
					<th scope="col">対象</th>
					<th scope="col">IP</th>
				</tr>
			</thead>
			<tbody>
				{items.map((item) => (
					<tr key={item.id}>
						<td data-label="日時">
							{formatJapaneseDateTime(item.occurredAtIso)}
						</td>
						<td data-label="利用者">
							{auditUserName(item.userId, nameSources.users)}
						</td>
						<td data-label="操作">{auditActionLabel(item.action)}</td>
						<td data-label="対象">
							<span>
								{auditTargetTypeLabel(item.targetType)}
								{item.targetId === null ? null : (
									<span className="small muted">
										{" "}
										{auditTargetName(item, nameSources)}
									</span>
								)}
							</span>
						</td>
						<td data-label="IP">{item.clientIp}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

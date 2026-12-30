import type { ConsultationListItem } from "../../domain/consultationListItem";
import {
	formatDuration,
	formatScheduledAt,
} from "../../domain/consultationListItem";
import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";
import ConsultationStatusBadge from "./ConsultationStatusBadge";
import "./ConsultationListTable.css";

export default function ConsultationListTable({
	rows,
	tenantSlug,
}: {
	rows: readonly ConsultationListItem[];
	tenantSlug: string;
}) {
	return (
		<table className="ui-table consultation-list-table">
			<thead>
				<tr>
					<th scope="col">相談名</th>
					<th scope="col">担当</th>
					<th scope="col">組織</th>
					<th scope="col">日時</th>
					<th scope="col">長さ</th>
					<th scope="col">状態</th>
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr
						key={row.id}
						className="consultation-list-row"
						onClick={(event) => {
							if (event.target instanceof Element && event.target.closest("a"))
								return;
							navigateInApp(
								`/t/${tenantSlug}/consultations/${encodeURIComponent(row.id)}`,
							);
						}}
					>
						<td data-label="相談名">
							<a
								href={`/t/${tenantSlug}/consultations/${encodeURIComponent(row.id)}`}
							>
								{row.title}
							</a>
						</td>
						<td data-label="担当">{row.assignee.name}</td>
						<td data-label="組織">{row.organization.name}</td>
						<td data-label="日時">{formatScheduledAt(row.scheduledAt)}</td>
						<td data-label="長さ">{formatDuration(row.durationMs)}</td>
						<td data-label="状態">
							<ConsultationStatusBadge
								status={row.status}
								failureCode={row.failureCode}
							/>
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

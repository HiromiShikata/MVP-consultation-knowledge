import { Badge } from "../../../../components/ui";
import { formatSlashDate } from "../../../../adapter/presentation/formatJapaneseDate";
import {
	REFERENCE_DOCUMENT_KIND_LABELS,
	REFERENCE_DOCUMENT_STATUS_LABELS,
} from "../../domain/referenceDocumentList";
import type { ReferenceDocumentListItem } from "../repository/useReferenceDocuments";

export type ReferenceDocumentListTableProps = {
	tenantSlug: string;
	items: readonly ReferenceDocumentListItem[];
};

export default function ReferenceDocumentListTable({
	tenantSlug,
	items,
}: ReferenceDocumentListTableProps) {
	return (
		<table className="ui-table reference-document-table">
			<thead>
				<tr>
					<th scope="col">資料名</th>
					<th scope="col">種類</th>
					<th scope="col">組織</th>
					<th scope="col">更新日</th>
					<th scope="col">状態</th>
				</tr>
			</thead>
			<tbody>
				{items.map((item) => (
					<tr key={item.id}>
						<td data-label="資料名">
							<a href={`/t/${tenantSlug}/reference-documents/${item.id}`}>
								{item.name}
							</a>
						</td>
						<td data-label="種類">
							{REFERENCE_DOCUMENT_KIND_LABELS[item.kind]}
						</td>
						<td data-label="組織">{item.organization.name}</td>
						<td data-label="更新日">{formatSlashDate(item.updatedAt)}</td>
						<td data-label="状態">
							<Badge tone={item.status === "valid" ? "success" : "neutral"}>
								{REFERENCE_DOCUMENT_STATUS_LABELS[item.status]}
							</Badge>
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

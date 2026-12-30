import { Badge, SectionCard } from "../../../../components/ui";
import type { OrganizationRow } from "../../domain/organizationRows";

export type OrganizationListTableProps = {
	rows: readonly OrganizationRow[];
	tenantSlug: string;
};

export default function OrganizationListTable({
	rows,
	tenantSlug,
}: OrganizationListTableProps) {
	return (
		<SectionCard title={`${rows.length}組織`}>
			<ul className="organization-tree" aria-label="組織の木構造">
				{rows.map((row) => (
					<li
						key={row.id}
						className="organization-tree-row"
						style={{ paddingLeft: `${12 + row.depth * 24}px` }}
					>
						<span>{row.name}</span>
						<span className="organization-tree-meta">
							<Badge tone="neutral">所属 {row.memberCount}名</Badge>
							<a
								href={`/t/${tenantSlug}/settings/organizations/${encodeURIComponent(row.id)}/edit`}
							>
								編集
							</a>
						</span>
					</li>
				))}
			</ul>
		</SectionCard>
	);
}

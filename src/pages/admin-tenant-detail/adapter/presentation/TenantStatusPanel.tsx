import { useState } from "react";
import { Button, LabelValueList, SectionCard } from "../../../../components/ui";
import { formatSlashDate } from "../../../../adapter/presentation/formatJapaneseDate";
import {
	TENANT_STATUS_LABELS,
	type AdminTenant,
	type AdminTenantUsage,
} from "../../../admin-tenants/domain/tenant";

export type TenantStatusPanelProps = {
	tenant: AdminTenant;
	usage: AdminTenantUsage;
	busy: boolean;
	onChangeStatus: () => void;
};

export default function TenantStatusPanel({
	tenant,
	usage,
	busy,
	onChangeStatus,
}: TenantStatusPanelProps) {
	const [confirming, setConfirming] = useState(false);
	const stopping = tenant.status === "active";
	return (
		<SectionCard title="テナント情報">
			<LabelValueList
				items={[
					{ label: "会社名", value: tenant.companyName },
					{ label: "URL 名", value: tenant.slug },
					{ label: "業種", value: tenant.industry },
					{
						label: "保存期間",
						value: `${Math.round(tenant.retentionDays / 365)}年`,
					},
					{ label: "作成日", value: formatSlashDate(usage.createdAtIso) },
					{ label: "利用者", value: `${usage.userCount}名` },
					{ label: "組織", value: `${usage.organizationCount}組織` },
					{ label: "状態", value: TENANT_STATUS_LABELS[tenant.status] },
				]}
			/>
			<LabelValueList
				items={[{ label: "相談", value: `${usage.consultationCount}件` }]}
			/>
			{confirming ? (
				<div className="row">
					<Button
						type="button"
						variant="danger-outline"
						disabled={busy}
						onClick={() => {
							setConfirming(false);
							onChangeStatus();
						}}
					>
						{stopping ? "停止を確定" : "再開を確定"}
					</Button>
					<Button
						type="button"
						variant="secondary"
						onClick={() => setConfirming(false)}
					>
						取り消す
					</Button>
				</div>
			) : (
				<Button
					type="button"
					variant={stopping ? "danger-outline" : "secondary"}
					disabled={busy}
					onClick={() => setConfirming(true)}
				>
					{stopping ? "テナントを停止" : "テナントを再開"}
				</Button>
			)}
		</SectionCard>
	);
}

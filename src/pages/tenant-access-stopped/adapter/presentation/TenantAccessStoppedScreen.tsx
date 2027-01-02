import InAppLink from "../../../../adapter/presentation/InAppLink";
import {
	Alert,
	Badge,
	Button,
	Card,
	LabelValueList,
} from "../../../../components/ui";
import { PERMISSION_LABELS } from "../../../../domain/entity/Permission";
import type { TenantAccessStopKind } from "../../domain/TenantAccessStop";
import "./TenantAccessStoppedScreen.css";

const contactValue = `「${PERMISSION_LABELS.manageContract}」権限のある担当者`;

const copyOf = (
	kind: TenantAccessStopKind,
	deletionScheduledLabel: string | null,
) => {
	switch (kind) {
		case "awaitingPayment":
			return {
				badge: "お支払い前",
				heading: "お支払いが必要です",
				body: "お支払いが完了すると、録音と質問を利用できます。",
				action: "お支払いに進む",
			};
		case "paymentFailed":
			return {
				badge: "利用停止中",
				heading: "お支払いを確認できません",
				body: "カードの支払いが完了していません。カードを更新して支払うと、利用を再開します。",
				action: "お支払い方法を確認",
			};
		case "ended":
			return {
				badge: "契約終了",
				heading: "契約期間が終了しました",
				body:
					deletionScheduledLabel === null
						? "データをエクスポートできる期限があります。"
						: `データは${deletionScheduledLabel}までエクスポートできます。`,
				action: null,
			};
	}
};

export default function TenantAccessStoppedScreen({
	kind,
	tenantName,
	deletionScheduledLabel,
	canManageContract,
	dataExportHref,
	planId,
	busy = false,
	errorMessage = null,
	onOpenPortal,
	onStartCheckout,
}: {
	kind: TenantAccessStopKind;
	tenantName: string;
	deletionScheduledLabel: string | null;
	canManageContract: boolean;
	dataExportHref: string;
	planId: string | null;
	busy?: boolean;
	errorMessage?: string | null;
	onOpenPortal?: () => void;
	onStartCheckout?: (planId: string) => void;
}) {
	const ended = kind === "ended";
	const copy = copyOf(kind, deletionScheduledLabel);
	const retention = ended
		? deletionScheduledLabel === null
			? []
			: [{ label: "データの保持", value: `${deletionScheduledLabel}まで` }]
		: [{ label: "データ", value: "契約終了後90日保持" }];
	const contact = canManageContract
		? []
		: [
				{
					label: ended ? "再契約の依頼先" : "お支払いの依頼先",
					value: contactValue,
				},
			];
	return (
		<div className="access-stopped">
			<Card>
				<Badge tone="danger">{copy.badge}</Badge>
				<h1>{copy.heading}</h1>
				<p>{copy.body}</p>
				{!canManageContract && <p>契約の管理者に確認してください。</p>}
				{errorMessage !== null && <Alert>{errorMessage}</Alert>}
				<LabelValueList
					items={[
						{ label: "テナント", value: tenantName },
						{ label: "録音と質問", value: "停止" },
						...retention,
						...contact,
					]}
				/>
				<div className="access-stopped-actions">
					{ended && (
						<InAppLink href={dataExportHref}>データをエクスポート</InAppLink>
					)}
					{canManageContract && !ended && (
						<Button disabled={busy} onClick={onOpenPortal}>
							{copy.action}
						</Button>
					)}
					{canManageContract && ended && planId !== null && (
						<Button disabled={busy} onClick={() => onStartCheckout?.(planId)}>
							再契約する
						</Button>
					)}
				</div>
			</Card>
		</div>
	);
}

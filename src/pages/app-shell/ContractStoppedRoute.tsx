import type { PermissionKey } from "../../domain/entity/Permission";
import { useBillingRead } from "../settings-billing/adapter/repository/useBillingRead";
import { tenantAccessStopKindOf } from "../tenant-access-stopped/domain/TenantAccessStop";
import TenantAccessStoppedPage from "../tenant-access-stopped";
import ContractNotActiveNotice from "./adapter/presentation/ContractNotActiveNotice";

export default function ContractStoppedRoute({
	tenantName,
	tenantSlug,
	permissions,
	billingHref,
}: {
	tenantName: string;
	tenantSlug: string;
	permissions: readonly PermissionKey[];
	billingHref: string;
}) {
	if (!permissions.includes("manageContract"))
		return (
			<ContractNotActiveNotice
				canManageContract={false}
				billingHref={billingHref}
			/>
		);
	return (
		<ManagerContractStoppedRoute
			tenantName={tenantName}
			tenantSlug={tenantSlug}
			permissions={permissions}
			billingHref={billingHref}
		/>
	);
}

function ManagerContractStoppedRoute({
	tenantName,
	tenantSlug,
	permissions,
	billingHref,
}: {
	tenantName: string;
	tenantSlug: string;
	permissions: readonly PermissionKey[];
	billingHref: string;
}) {
	const { billing, failure } = useBillingRead();
	if (failure !== null)
		return (
			<ContractNotActiveNotice
				canManageContract={true}
				billingHref={billingHref}
			/>
		);
	if (billing === null) return <p role="status">読み込み中</p>;
	const contract = billing.contract;
	const kind = tenantAccessStopKindOf(contract);
	if (contract === null || kind === null)
		return (
			<ContractNotActiveNotice
				canManageContract={true}
				billingHref={billingHref}
			/>
		);
	return (
		<TenantAccessStoppedPage
			tenantName={tenantName}
			tenantSlug={tenantSlug}
			permissions={permissions}
			stop={{
				kind,
				deletionScheduledAtIso: contract.deletionScheduledAtIso,
			}}
			children={null}
		/>
	);
}

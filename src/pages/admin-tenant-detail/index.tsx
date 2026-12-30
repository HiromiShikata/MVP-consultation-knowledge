import { useState } from "react";
import { Alert, PageHeading } from "../../components/ui";
import { updateAdminTenantStatus } from "../admin-tenants/adapter/repository/useAdminTenants";
import { nextTenantStatusFor } from "../admin-tenants/domain/tenant";
import { useAdminTenant } from "./adapter/repository/useAdminTenant";
import TenantStatusPanel from "./adapter/presentation/TenantStatusPanel";

export type AdminTenantDetailPageProps = { slug: string };

export default function AdminTenantDetailPage({
	slug,
}: AdminTenantDetailPageProps) {
	const { tenant, usage, loadError, reload } = useAdminTenant(slug);
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	if (loadError) return <Alert>テナントが見つかりません</Alert>;
	if (tenant === null || usage === null) return <p>読み込み中</p>;
	return (
		<>
			<PageHeading title={tenant.companyName} />
			{errorMessage && <Alert>{errorMessage}</Alert>}
			<TenantStatusPanel
				tenant={tenant}
				usage={usage}
				busy={busy}
				onChangeStatus={() => {
					setBusy(true);
					setErrorMessage(null);
					updateAdminTenantStatus(
						tenant.slug,
						nextTenantStatusFor(tenant.status),
					)
						.then(reload)
						.catch(() => setErrorMessage("状態を変更できませんでした"))
						.finally(() => setBusy(false));
				}}
			/>
		</>
	);
}

import { useState } from "react";
import { Alert, PageHeading } from "../../components/ui";
import TenantSettingsForm from "./adapter/presentation/TenantSettingsForm";
import { useTenantSettings } from "./adapter/repository/useTenantSettings";

export default function SettingsTenantPage() {
	const { settings, loadError, save } = useTenantSettings();
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	if (loadError) return <Alert>テナント設定を読み込めませんでした</Alert>;
	if (settings === null) return <p>読み込み中</p>;
	return (
		<>
			<PageHeading title="テナント設定" />
			<TenantSettingsForm
				key={`${settings.companyName}-${settings.industry}-${settings.retentionDays}`}
				initial={settings}
				busy={busy}
				errorMessage={errorMessage}
				onSubmit={(next) => {
					setBusy(true);
					setErrorMessage(null);
					setSaved(false);
					save(next)
						.then(() => setSaved(true))
						.catch(() => setErrorMessage("テナント設定を保存できませんでした"))
						.finally(() => setBusy(false));
				}}
			/>
			{saved && <p role="status">保存しました</p>}
		</>
	);
}

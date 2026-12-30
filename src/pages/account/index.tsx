import { useState } from "react";
import { Alert, Button } from "../../components/ui";
import AccountForm from "./adapter/presentation/AccountForm";
import { useAccount } from "./adapter/repository/useAccount";

export default function AccountPage() {
	const { account, loadError, reload, save } = useAccount();
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	if (loadError)
		return (
			<>
				<Alert>アカウントを読み込めませんでした</Alert>
				<Button type="button" variant="secondary" onClick={reload}>
					再試行
				</Button>
			</>
		);
	if (account === null) return <p>読み込み中</p>;
	return (
		<AccountForm
			key={`${account.name}-${account.email}`}
			name={account.name}
			email={account.email}
			tenantName={account.tenantName}
			organizationName={account.organizationName ?? "—"}
			errorMessage={errorMessage}
			busy={busy}
			onSubmit={(update) => {
				setBusy(true);
				setErrorMessage(null);
				save(update)
					.catch(() => setErrorMessage("保存に失敗しました"))
					.finally(() => setBusy(false));
			}}
		/>
	);
}

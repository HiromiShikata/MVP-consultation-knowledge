import { useEffect } from "react";
import { apiFailureMessage } from "../../adapter/presentation/apiFailureMessage";
import { useSingleAction } from "../../adapter/presentation/useSingleAction";
import { ApiError } from "../../adapter/repository/http/apiRequest";
import { Alert, PageHeading, LoadingStatus } from "../../components/ui";
import { useAppShellMe } from "../app-shell/adapter/repository/useAppShellMe";
import { useBillingRead } from "../settings-billing/adapter/repository/useBillingRead";
import DataExportPanel from "./adapter/presentation/DataExportPanel";
import { requestDataExport } from "./adapter/repository/dataExportRequests";
import { useDataExportFilesRead } from "./adapter/repository/useDataExportFilesRead";
import { useDataExportRead } from "./adapter/repository/useDataExportRead";
import { dataExportStateOf } from "./domain/TenantDataExportView";
import { useDocumentTitle } from "../useDocumentTitle";

/** How often the page re-reads the history while an export is being prepared. */
const PREPARING_POLL_MS = 30_000;
const PREPARING_FAST_POLL_MS = 3_000;
const PREPARING_FAST_WINDOW_MS = 60_000;

export default function SettingsDataExportPage() {
	useDocumentTitle("データの書き出し");
	const { items, failure, reload } = useDataExportRead();
	const { billing, failure: billingFailure } = useBillingRead();
	const me = useAppShellMe();
	const { busy, errorMessage, run } = useSingleAction();
	const nowIso = new Date().toISOString();
	const fileLists = useDataExportFilesRead(
		(items ?? [])
			.filter((item) => dataExportStateOf(item, nowIso) === "ready")
			.map((item) => item.id),
	);
	const preparing = (items ?? []).some(
		(item) => dataExportStateOf(item, nowIso) === "preparing",
	);
	useEffect(() => {
		if (!preparing) return;
		const startedAt = Date.now();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const scheduleNext = () => {
			const elapsed = Date.now() - startedAt;
			const delay =
				elapsed < PREPARING_FAST_WINDOW_MS
					? PREPARING_FAST_POLL_MS
					: PREPARING_POLL_MS;
			timer = setTimeout(() => {
				void reload();
				scheduleNext();
			}, delay);
		};
		scheduleNext();
		return () => clearTimeout(timer);
	}, [preparing, reload]);
	const billingForbidden =
		billingFailure instanceof ApiError && billingFailure.status === 403;
	return (
		<>
			<PageHeading title="データの書き出し" />
			{failure !== null && <Alert>{apiFailureMessage(failure)}</Alert>}
			{errorMessage !== null && <Alert>{errorMessage}</Alert>}
			{billingFailure !== null && !billingForbidden && (
				<Alert>保持期限: {apiFailureMessage(billingFailure)}</Alert>
			)}
			{(items === null || me === null) && failure === null && <LoadingStatus />}
			{items !== null && me !== null && (
				<DataExportPanel
					tenantName={me.tenantName}
					retentionDeadlineIso={
						billing?.contract?.deletionScheduledAtIso ?? null
					}
					items={items}
					fileLists={fileLists}
					nowIso={nowIso}
					creating={busy}
					onCreate={() => run(() => requestDataExport().then(reload))}
				/>
			)}
		</>
	);
}

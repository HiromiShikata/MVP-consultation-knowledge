import { Alert, Button, Card, PageHeading } from "../../components/ui";
import { apiFailureMessage } from "../../adapter/presentation/apiFailureMessage";
import UsagePanel from "./adapter/presentation/UsagePanel";
import { useTenantUsage } from "./adapter/repository/useTenantUsage";
import { usageViewOf } from "./domain/usageView";
import { useDocumentTitle } from "../useDocumentTitle";

export default function SettingsUsagePage() {
	useDocumentTitle("利用状況");
	const { state, usage, failure, reload } = useTenantUsage();
	return (
		<>
			<PageHeading title="利用状況" />
			{state === "loading" && <p role="status">読み込み中</p>}
			{state === "failed" && (
				<Alert>
					{apiFailureMessage(failure)}
					<Button type="button" onClick={reload}>
						再試行
					</Button>
				</Alert>
			)}
			{state === "none" && (
				<Card>
					<p>利用の上限はありません</p>
				</Card>
			)}
			{state === "ready" && usage && <UsagePanel view={usageViewOf(usage)} />}
		</>
	);
}

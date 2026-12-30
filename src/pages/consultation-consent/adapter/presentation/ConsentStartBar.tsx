import { Alert, Button } from "../../../../components/ui";

export default function ConsentStartBar({
	granted,
	total,
	canStart,
	hasDeclined,
	onStart,
}: {
	granted: number;
	total: number;
	canStart: boolean;
	hasDeclined: boolean;
	onStart: () => void;
}) {
	return (
		<section className="consent-start-bar" aria-label="記録の開始">
			<p>
				同意 {granted} / {total}
			</p>
			{hasDeclined && (
				<Alert>同意しない方がいるため、記録を始められません</Alert>
			)}
			<Button type="button" disabled={!canStart} onClick={onStart}>
				記録を始める
			</Button>
		</section>
	);
}

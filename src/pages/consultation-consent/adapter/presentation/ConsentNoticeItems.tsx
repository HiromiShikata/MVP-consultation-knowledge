import "./ConsentNoticeItems.css";

export default function ConsentNoticeItems({
	items,
}: {
	items: readonly { label: string; value: string }[];
}) {
	return (
		<dl className="consent-notice">
			{items.map((item) => (
				<div key={item.label} className="consent-notice-row">
					<dt>{item.label}</dt>
					<dd>{item.value}</dd>
				</div>
			))}
		</dl>
	);
}

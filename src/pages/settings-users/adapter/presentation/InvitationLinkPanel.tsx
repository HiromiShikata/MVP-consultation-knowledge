import { CopyValueButton } from "../../../../components/ui/CopyValueButton";

export type InvitationLinkPanelProps = {
	label: string;
	url: string;
};

export default function InvitationLinkPanel({
	label,
	url,
}: InvitationLinkPanelProps) {
	return (
		<section aria-label={label} className="invitation-link-panel">
			<p className="muted">{label}</p>
			<code className="invitation-link-value">{url}</code>
			<CopyValueButton value={url} label={label} />
		</section>
	);
}

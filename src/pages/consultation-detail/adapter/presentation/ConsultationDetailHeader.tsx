import { Badge, Button } from "../../../../components/ui";
import {
	CONFIRMATION_GAP_LABELS,
	type ConfirmationGap,
} from "../../domain/consultationDetailTypes";

export type ConsultationDetailHeaderProps = {
	title: string;
	statusLabel: string;
	canConfirm: boolean;
	confirming: boolean;
	gaps: ConfirmationGap[];
	onConfirm: () => void;
};

export default function ConsultationDetailHeader({
	title,
	statusLabel,
	canConfirm,
	confirming,
	gaps,
	onConfirm,
}: ConsultationDetailHeaderProps) {
	return (
		<header>
			<div className="page-heading">
				<h1>{title}</h1>
				<Badge>{statusLabel}</Badge>
				{canConfirm ? (
					<Button type="button" disabled={confirming} onClick={onConfirm}>
						確認済みにする
					</Button>
				) : null}
			</div>
			{gaps.length > 0 ? (
				<ul role="alert">
					{gaps.map((gap) => (
						<li key={gap}>{CONFIRMATION_GAP_LABELS[gap]}</li>
					))}
				</ul>
			) : null}
		</header>
	);
}

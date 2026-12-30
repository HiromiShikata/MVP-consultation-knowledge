import { Badge, type BadgeTone } from "../../../../components/ui";
import {
	CONSULTATION_STATUS_LABELS,
	type ConsultationFailureCode,
	type ConsultationStatus,
} from "../../domain/consultationListItem";

const TONES: Record<ConsultationStatus, BadgeTone> = {
	registered: "neutral",
	recording: "neutral",
	transcribing: "neutral",
	awaitingReview: "neutral",
	confirmed: "success",
	failed: "danger",
};

export default function ConsultationStatusBadge({
	status,
	failureCode,
}: {
	status: ConsultationStatus;
	failureCode: ConsultationFailureCode | null;
}) {
	return (
		<Badge tone={TONES[status]} data-failure-code={failureCode ?? undefined}>
			{CONSULTATION_STATUS_LABELS[status]}
		</Badge>
	);
}

import "./ParticipantConsentList.css";
import type { ParticipantConsentView } from "../../domain/consentProgress";
import { Button } from "../../../../components/ui";

const DECISION_LABELS = {
	pending: "本人確認待ち",
	granted: "同意済み",
	declined: "同意しない",
} as const;

export default function ParticipantConsentList({
	participants,
	busy,
	onDecide,
}: {
	participants: readonly ParticipantConsentView[];
	busy: boolean;
	onDecide: (participantId: string, decision: "granted" | "declined") => void;
}) {
	return (
		<ul className="participant-consent-list">
			{participants.map((participant) => (
				<li key={participant.id} className="item">
					<b>{participant.displayName}</b>
					<span>{DECISION_LABELS[participant.consent.decision]}</span>
					<span className="consent-actions">
						<Button
							type="button"
							disabled={busy || participant.consent.decision !== "pending"}
							onClick={() => onDecide(participant.id, "granted")}
						>
							同意する
						</Button>
						<Button
							type="button"
							variant="secondary"
							disabled={busy || participant.consent.decision !== "pending"}
							onClick={() => onDecide(participant.id, "declined")}
						>
							同意しない
						</Button>
					</span>
				</li>
			))}
		</ul>
	);
}

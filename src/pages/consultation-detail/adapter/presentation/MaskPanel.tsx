import { useState } from "react";
import { Button } from "../../../../components/ui";
import {
	MASK_KIND_LABELS,
	type MaskDecision,
	type MaskItem,
	type MaskKind,
} from "../../domain/consultationDetailTypes";

export type PendingMaskRange = {
	passageId: string;
	startChar: number;
	endChar: number;
	span: string;
};

export type MaskPanelProps = {
	masks: MaskItem[];
	pendingRange: PendingMaskRange | null;
	busy: boolean;
	readOnly?: boolean;
	onDecide: (maskId: string, decision: MaskDecision) => void;
	onAddPending: (kind: MaskKind) => void;
	onCancelPending: () => void;
};

const DECISION_LABELS: Record<MaskDecision, string> = {
	proposed: "候補",
	accepted: "採用",
	rejected: "却下",
};

const NEXT_DECISIONS: Record<MaskDecision, MaskDecision[]> = {
	proposed: ["accepted", "rejected"],
	accepted: ["rejected"],
	rejected: ["accepted"],
};

const DECISION_ACTION_LABELS: Record<MaskDecision, string> = {
	proposed: "候補に戻す",
	accepted: "採用",
	rejected: "却下",
};

export default function MaskPanel({
	masks,
	pendingRange,
	busy,
	readOnly = false,
	onDecide,
	onAddPending,
	onCancelPending,
}: MaskPanelProps) {
	const [kind, setKind] = useState<MaskKind>("personName");
	if (readOnly) return null;
	return (
		<section aria-label="伏せ字">
			<h3 className="detail-panel-title">伏せ字</h3>
			{pendingRange === null ? null : (
				<div>
					<p>選んだ範囲: {pendingRange.span}</p>
					<select
						aria-label="伏せ字の種類"
						value={kind}
						onChange={(event) => setKind(event.target.value as MaskKind)}
					>
						{(Object.keys(MASK_KIND_LABELS) as MaskKind[]).map((option) => (
							<option key={option} value={option}>
								{MASK_KIND_LABELS[option]}
							</option>
						))}
					</select>
					<Button
						type="button"
						disabled={busy}
						onClick={() => onAddPending(kind)}
					>
						伏せ字にする
					</Button>
					<Button type="button" variant="secondary" onClick={onCancelPending}>
						取り消し
					</Button>
				</div>
			)}
			<ul style={{ listStyle: "none", padding: 0 }}>
				{masks.map((mask) => (
					<li key={mask.id}>
						<span>{mask.span}</span> <span>{MASK_KIND_LABELS[mask.kind]}</span>{" "}
						<span>{mask.source === "ai" ? "AI の候補" : "手入力"}</span>{" "}
						<span>{DECISION_LABELS[mask.decision]}</span>
						{NEXT_DECISIONS[mask.decision].map((decision) => (
							<Button
								key={decision}
								type="button"
								variant="secondary"
								disabled={
									busy || (mask.source === "manual" && decision === "proposed")
								}
								onClick={() => onDecide(mask.id, decision)}
							>
								{DECISION_ACTION_LABELS[decision]}
							</Button>
						))}
					</li>
				))}
			</ul>
		</section>
	);
}

import { documentHeading, documentQuote } from "../../domain/documentQuote";
import { CheckCircle2, Clock3, UserRound } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import {
	formatJapaneseDate,
	formatJapaneseDateTime,
} from "../../../../adapter/presentation/formatJapaneseDate";
import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";
import { Card } from "../../../../components/ui";
import {
	citationHrefOf,
	displayedCitationsOf,
	type QuestionCitation,
} from "../../domain/questionDetail";

export type EvidenceCardProps = {
	tenantSlug: string;
	citations: readonly QuestionCitation[];
};
type Trust = { level: "high" | "medium" | "low"; reason: string };

export function EvidenceTrust({ trust }: { trust: Trust }) {
	const labels = { high: "高", medium: "中", low: "低" };
	return (
		<div className="evidence-trust">
			<span className={`evidence-badge evidence-badge-${trust.level}`}>
				信頼の目安 {labels[trust.level]}
			</span>
			<span>{trust.reason}</span>
		</div>
	);
}

function EvidenceValue({
	value,
	missing,
}: {
	value: ReactNode;
	missing: string;
}) {
	return value == null || value === "" ? (
		<span className="evidence-missing">{missing}の記録なし</span>
	) : (
		value
	);
}

function EvidenceItem({
	tenantSlug,
	citation,
}: {
	tenantSlug: string;
	citation: QuestionCitation;
}) {
	const href = citationHrefOf(citation, tenantSlug);
	const open = (event: MouseEvent<HTMLAnchorElement>) => {
		event.preventDefault();
		navigateInApp(href);
	};
	const trust = citation.trust ?? {
		level: "low" as const,
		reason: "信頼の目安を判定する情報がありません。",
	};
	let homepage: string | null = null;
	if (citation.kind === "referenceDocumentPassage" && citation.url) {
		try {
			const url = new URL(citation.url);
			if (url.protocol === "https:" || url.protocol === "http:")
				homepage = citation.url;
		} catch {
			homepage = null;
		}
	}
	return (
		<li className="evidence-item">
			<EvidenceTrust trust={trust} />
			<p className="evidence-quote">
				「
				{citation.kind === "referenceDocumentPassage"
					? documentQuote(citation.quote)
					: citation.quote}
				」
			</p>
			{citation.kind === "consultationPassage" ? (
				<div className="evidence-details">
					<div className="evidence-line">
						<UserRound aria-hidden="true" size={16} />
						<span>
							<EvidenceValue value={citation.speakerName} missing="発言者" />
							{"　"}
							<EvidenceValue
								value={citation.speakerDepartment}
								missing="所属部署"
							/>{" "}
							<EvidenceValue value={citation.speakerPosition} missing="役職" />
							{"　"}
							<EvidenceValue
								value={
									citation.experienceYears == null
										? null
										: `経験${citation.experienceYears}年`
								}
								missing="経験年数"
							/>
						</span>
					</div>
					<div className="evidence-line">
						<Clock3 aria-hidden="true" size={16} />
						<span>
							<EvidenceValue
								value={
									citation.recordedAt
										? formatJapaneseDateTime(citation.recordedAt)
										: null
								}
								missing="発言日時"
							/>
							{"　"}
							<span className="evidence-addressee">
								<EvidenceValue
									value={
										citation.addresseeName
											? citation.addresseeName === "お客様"
												? "お客様への発言"
												: `${citation.addresseeName}さんへの発言`
											: null
									}
									missing="発言先"
								/>
							</span>
						</span>
					</div>
					<div className="evidence-line">
						<CheckCircle2 aria-hidden="true" size={16} />
						<span>
							{citation.confirmedByName || citation.confirmedAt ? (
								<>
									<EvidenceValue
										value={
											citation.confirmedAt
												? `${formatJapaneseDate(citation.confirmedAt)}に`
												: null
										}
										missing="確認日"
									/>
									<EvidenceValue
										value={
											citation.confirmedByName
												? `${citation.confirmedByName}さんが内容を確認`
												: null
										}
										missing="確認者"
									/>
								</>
							) : (
								<span className="evidence-missing">
									内容の確認はまだありません
								</span>
							)}
						</span>
					</div>
				</div>
			) : (
				<div className="evidence-details">
					<p>
						<strong>{citation.name}</strong>
						{"　"}
						<EvidenceValue value={citation.version} missing="版" />
						{"　"}
						<EvidenceValue
							value={
								citation.heading
									? `${documentHeading(citation.heading)}の項`
									: null
							}
							missing="見出し"
						/>
					</p>
					<p>
						<EvidenceValue
							value={
								citation.issuingDepartment
									? `${citation.issuingDepartment}が発行`
									: null
							}
							missing="発行部署"
						/>
						{"　"}
						<EvidenceValue
							value={
								citation.lastUpdatedAt
									? `${formatJapaneseDate(citation.lastUpdatedAt)}更新`
									: null
							}
							missing="更新日"
						/>
					</p>
					{homepage ? (
						<a href={homepage} target="_blank" rel="noopener noreferrer">
							ホームページで見る
						</a>
					) : citation.url ? (
						<span className="evidence-missing">URLを開けません</span>
					) : null}
				</div>
			)}
			<div className="evidence-source">
				<span className="evidence-source-link">
					<a href={href} onClick={open}>
						{citation.kind === "consultationPassage"
							? citation.consultationTitle
							: citation.name}
						を開く
					</a>
					{citation.kind === "consultationPassage"
						? ` ・ ${citation.timeLabel}`
						: null}
				</span>
				{citation.kind === "consultationPassage" &&
				citation.screenCapture !== null ? (
					<img
						className="evidence-screen"
						src={citation.screenCapture.url}
						alt={`${citation.consultationTitle} ${citation.timeLabel} の画面`}
						loading="lazy"
					/>
				) : null}
			</div>
		</li>
	);
}

export default function EvidenceCard({
	tenantSlug,
	citations,
}: EvidenceCardProps) {
	const shown = displayedCitationsOf(citations);
	return (
		<Card className="evidence-card">
			<h2>根拠 {shown.length} 件</h2>
			{shown.length === 0 ? (
				<p className="muted">根拠はありません</p>
			) : (
				<ul className="evidence-list">
					{shown.map((citation) => (
						<EvidenceItem
							key={
								citation.kind === "consultationPassage"
									? citation.passageId
									: `${citation.referenceDocumentId}-${citation.sequence}`
							}
							tenantSlug={tenantSlug}
							citation={citation}
						/>
					))}
				</ul>
			)}
		</Card>
	);
}

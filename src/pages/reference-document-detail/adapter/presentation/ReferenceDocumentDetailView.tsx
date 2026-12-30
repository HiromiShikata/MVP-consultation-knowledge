import type { MouseEvent } from "react";
import { formatJapaneseDate } from "../../../../adapter/presentation/formatJapaneseDate";
import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";
import { PageHeading } from "../../../../components/ui";
import {
	REFERENCE_DOCUMENT_KIND_LABELS,
	REFERENCE_DOCUMENT_STATUS_LABELS,
	type ReferenceDocumentKindCode,
	type ReferenceDocumentStatusCode,
} from "../../../reference-documents/domain/referenceDocumentList";
import "./ReferenceDocumentDetailView.css";

export type ReferenceDocumentDetailViewProps = {
	version?: string | null;
	issuingDepartment?: string | null;
	lastUpdatedAt?: string | null;
	url?: string | null;
	name: string;
	kind: ReferenceDocumentKindCode;
	organizationName: string;
	sharedToChildOrganizations: boolean;
	status: ReferenceDocumentStatusCode;
	passages: {
		items: readonly {
			id: string;
			sequence: number;
			text: string;
			heading?: string | null;
		}[];
		total: number;
		limit: number;
		offset: number;
	};
	highlightedSequence: number | null;
	previousHref: string | null;
	nextHref: string | null;
	listHref: string;
};

function AppLink({ href, children }: { href: string; children: string }) {
	return (
		<a
			href={href}
			onClick={(event: MouseEvent<HTMLAnchorElement>) => {
				event.preventDefault();
				navigateInApp(href);
			}}
		>
			{children}
		</a>
	);
}

// Brings the cited paragraph into view when the page opens on it.
const scrollIntoViewOnMount = (element: HTMLLIElement | null) => {
	element?.scrollIntoView?.({ block: "center" });
};

export default function ReferenceDocumentDetailView({
	version,
	issuingDepartment,
	lastUpdatedAt,
	url,
	name,
	kind,
	organizationName,
	sharedToChildOrganizations,
	status,
	passages,
	highlightedSequence,
	previousHref,
	nextHref,
	listHref,
}: ReferenceDocumentDetailViewProps) {
	return (
		<>
			<PageHeading title={name} />
			<p className="reference-document-back">
				<AppLink href={listHref}>資料一覧</AppLink>
			</p>
			<dl className="reference-document-facts">
				<div>
					<dt>種類</dt>
					<dd>{REFERENCE_DOCUMENT_KIND_LABELS[kind]}</dd>
				</div>
				<div>
					<dt>組織</dt>
					<dd>{organizationName}</dd>
				</div>
				<div>
					<dt>子組織</dt>
					<dd>{sharedToChildOrganizations ? "共有" : "共有しない"}</dd>
				</div>
				<div>
					<dt>状態</dt>
					<dd>{REFERENCE_DOCUMENT_STATUS_LABELS[status]}</dd>
				</div>
				<div>
					<dt>版</dt>
					<dd>{version || "記録なし"}</dd>
				</div>
				<div>
					<dt>発行部署</dt>
					<dd>{issuingDepartment || "記録なし"}</dd>
				</div>
				<div>
					<dt>最終更新日</dt>
					<dd>
						{lastUpdatedAt ? formatJapaneseDate(lastUpdatedAt) : "記録なし"}
					</dd>
				</div>
				{url ? (
					<div>
						<dt>ホームページ</dt>
						<dd>
							{safeHttpUrl(url) ? (
								<a href={url ?? ""} target="_blank" rel="noopener noreferrer">
									{url}
								</a>
							) : (
								"記録なし"
							)}
						</dd>
					</div>
				) : null}
			</dl>
			{passages.total === 0 ? (
				<p>段落はありません</p>
			) : (
				<>
					<ul className="reference-passage-list">
						{passages.items.map((passage) => {
							const highlighted = passage.sequence === highlightedSequence;
							return (
								<li
									key={passage.id}
									id={`passage-${passage.sequence}`}
									ref={highlighted ? scrollIntoViewOnMount : undefined}
									className={
										highlighted
											? "reference-passage is-highlighted"
											: "reference-passage"
									}
									aria-current={highlighted ? "true" : undefined}
								>
									<span>{passage.heading || "記録なし"}</span>
									<p>
										{passage.heading
											? passage.text.replace(/^#{1,6}\s+[^\n]+\n/, "")
											: passage.text}
									</p>
								</li>
							);
						})}
					</ul>
					{previousHref === null && nextHref === null ? null : (
						<nav className="reference-passage-pager" aria-label="段落の移動">
							{previousHref === null ? null : (
								<AppLink href={previousHref}>前へ</AppLink>
							)}
							{nextHref === null ? null : (
								<AppLink href={nextHref}>次へ</AppLink>
							)}
						</nav>
					)}
				</>
			)}
		</>
	);
}

function safeHttpUrl(value: string | null | undefined): boolean {
	if (!value) return false;
	try {
		const parsed = new URL(value);
		return parsed.protocol === "https:" || parsed.protocol === "http:";
	} catch {
		return false;
	}
}

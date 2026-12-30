import { useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, Button, Card, Input, PageHeading } from "../../components/ui";
import ReferenceDocumentListTable from "./adapter/presentation/ReferenceDocumentListTable";
import ReferenceDocumentListTabs from "./adapter/presentation/ReferenceDocumentListTabs";
import "./adapter/presentation/ReferenceDocumentListTable.css";
import { useReferenceDocuments } from "./adapter/repository/useReferenceDocuments";
import {
	buildReferenceDocumentListHref,
	REFERENCE_DOCUMENT_PAGE_SIZE,
	REFERENCE_DOCUMENT_READ_PERMISSIONS,
	REFERENCE_DOCUMENT_TAB_LABELS,
	REFERENCE_DOCUMENT_TABS,
	parseReferenceDocumentListSearch,
} from "./domain/referenceDocumentList";

export type ReferenceDocumentsPageProps = {
	tenantSlug: string;
	permissions: readonly string[];
};

export default function ReferenceDocumentsPage({
	tenantSlug,
	permissions,
}: ReferenceDocumentsPageProps) {
	const canRead = REFERENCE_DOCUMENT_READ_PERMISSIONS.some((permission) =>
		permissions.includes(permission),
	);
	const canManage = permissions.includes("manageReferenceDocuments");
	const current = parseReferenceDocumentListSearch(window.location.search);
	const [searchText, setSearchText] = useState(current.q);
	const list = useReferenceDocuments(
		{
			tab: current.tab,
			q: current.q,
			offset: current.offset,
			limit: REFERENCE_DOCUMENT_PAGE_SIZE,
		},
		canRead,
	);
	const heading = (
		<PageHeading
			title="資料一覧"
			badge={
				canManage ? (
					<Button
						type="button"
						onClick={() =>
							navigateInApp(`/t/${tenantSlug}/reference-documents/new`)
						}
					>
						資料を登録
					</Button>
				) : null
			}
		/>
	);
	if (!canRead)
		return (
			<>
				{heading}
				<Alert>この画面を見る権限がありません</Alert>
			</>
		);
	if (list.status === "loading")
		return (
			<>
				{heading}
				<p>読み込み中</p>
			</>
		);
	if (list.status === "failed")
		return (
			<>
				{heading}
				<Alert>資料を読み込めませんでした</Alert>
				<Button type="button" variant="secondary" onClick={list.reload}>
					再試行
				</Button>
			</>
		);
	const { data } = list;
	const hrefOf = (
		state: Parameters<typeof buildReferenceDocumentListHref>[1],
	) => buildReferenceDocumentListHref(tenantSlug, state);
	const tabItems = REFERENCE_DOCUMENT_TABS.map((tab) => ({
		tab,
		label: REFERENCE_DOCUMENT_TAB_LABELS[tab],
		count: data.counts[tab],
		href: hrefOf({ tab, q: current.q, offset: 0 }),
	}));
	const previousOffset = Math.max(
		0,
		current.offset - REFERENCE_DOCUMENT_PAGE_SIZE,
	);
	const hasNext = current.offset + REFERENCE_DOCUMENT_PAGE_SIZE < data.total;
	return (
		<>
			{heading}
			<Card className="reference-document-list">
				<div className="reference-document-toolbar">
					<form
						onSubmit={(event) => {
							event.preventDefault();
							navigateInApp(
								hrefOf({ tab: current.tab, q: searchText.trim(), offset: 0 }),
							);
						}}
					>
						<Input
							type="search"
							aria-label="資料名で検索"
							placeholder="資料名で検索"
							value={searchText}
							onChange={(event) => setSearchText(event.target.value)}
						/>
					</form>
					<ReferenceDocumentListTabs items={tabItems} selected={current.tab} />
				</div>
				{data.counts.all === 0 ? (
					<p>資料はまだありません</p>
				) : data.items.length === 0 ? (
					<p>該当する資料はありません</p>
				) : (
					<ReferenceDocumentListTable
						tenantSlug={tenantSlug}
						items={data.items}
					/>
				)}
			</Card>
			{current.offset > 0 ? (
				<a
					href={hrefOf({
						tab: current.tab,
						q: current.q,
						offset: previousOffset,
					})}
				>
					前へ
				</a>
			) : null}
			{hasNext ? (
				<a
					href={hrefOf({
						tab: current.tab,
						q: current.q,
						offset: current.offset + REFERENCE_DOCUMENT_PAGE_SIZE,
					})}
				>
					次へ
				</a>
			) : null}
		</>
	);
}

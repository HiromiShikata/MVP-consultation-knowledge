import { Alert, PageHeading } from "../../components/ui";
import { useReferenceDocumentDetail } from "./adapter/repository/useReferenceDocumentDetail";
import ReferenceDocumentDetailView from "./adapter/presentation/ReferenceDocumentDetailView";
import {
	passagePagerOf,
	passageWindowOffsetOf,
	REFERENCE_DOCUMENT_DETAIL_PAGE_SIZE,
	referenceDocumentDetailHrefOf,
} from "./domain/referenceDocumentDetail";
import { REFERENCE_DOCUMENT_READ_PERMISSIONS } from "../reference-documents/domain/referenceDocumentList";

export type ReferenceDocumentDetailPageProps = {
	tenantSlug: string;
	permissions: readonly string[];
	referenceDocumentId: string;
	passage: number | null;
	offset: number | null;
};

export default function ReferenceDocumentDetailPage({
	tenantSlug,
	permissions,
	referenceDocumentId,
	passage,
	offset,
}: ReferenceDocumentDetailPageProps) {
	const canRead = REFERENCE_DOCUMENT_READ_PERMISSIONS.some((permission) =>
		permissions.includes(permission),
	);
	const limit = REFERENCE_DOCUMENT_DETAIL_PAGE_SIZE;
	const resolvedOffset =
		offset ?? (passage === null ? 0 : passageWindowOffsetOf(passage, limit));
	const detail = useReferenceDocumentDetail(
		referenceDocumentId,
		{ offset: resolvedOffset, limit },
		canRead,
	);
	const listHref = `/t/${tenantSlug}/reference-documents`;
	if (!canRead)
		return (
			<>
				<PageHeading title="資料" />
				<Alert>この画面を見る権限がありません</Alert>
			</>
		);
	if (detail.status === "loading") return <p>読み込み中</p>;
	if (detail.status === "notFound")
		return (
			<>
				<PageHeading title="資料" />
				<Alert>資料が見つかりません</Alert>
			</>
		);
	if (detail.status === "failed")
		return (
			<>
				<PageHeading title="資料" />
				<Alert>資料を読み込めませんでした</Alert>
			</>
		);
	const { data } = detail;
	const pager = passagePagerOf({
		offset: data.passages.offset,
		limit: data.passages.limit,
		total: data.passages.total,
	});
	const hrefAt = (nextOffset: number) =>
		referenceDocumentDetailHrefOf(tenantSlug, referenceDocumentId, {
			passage: null,
			offset: nextOffset,
		});
	return (
		<ReferenceDocumentDetailView
			version={data.version}
			issuingDepartment={data.issuingDepartment}
			lastUpdatedAt={data.lastUpdatedAt}
			url={data.url}
			name={data.name}
			kind={data.kind}
			organizationName={data.organization.name}
			sharedToChildOrganizations={data.sharedToChildOrganizations}
			status={data.status}
			passages={data.passages}
			highlightedSequence={passage}
			previousHref={
				pager.previousOffset === null ? null : hrefAt(pager.previousOffset)
			}
			nextHref={pager.nextOffset === null ? null : hrefAt(pager.nextOffset)}
			listHref={listHref}
		/>
	);
}

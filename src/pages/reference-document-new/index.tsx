import { useRef, useState } from "react";
import { useReferenceDocumentPreviousVersions } from "./adapter/repository/useReferenceDocumentPreviousVersions";
import { ApiError } from "../../adapter/repository/http/apiRequest";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, PageHeading } from "../../components/ui";
import ReferenceDocumentForm, {
	type ReferenceDocumentFormErrors,
	type ReferenceDocumentFormValues,
} from "./adapter/presentation/ReferenceDocumentForm";
import { extractPdfText } from "./adapter/pdf/extractPdfText";
import {
	createReferenceDocument,
	useManageableReferenceDocumentOrganizations,
} from "../reference-documents/adapter/repository/useReferenceDocuments";
import {
	isReferenceDocumentPdfFile,
	referenceDocumentContentTypeOf,
	referenceDocumentNameAfterFileSelected,
	type ReferenceDocumentContentType,
} from "./domain/referenceDocumentFile";

export type ReferenceDocumentNewPageProps = {
	tenantSlug: string;
	permissions: readonly string[];
};

const EMPTY_VALUES: ReferenceDocumentFormValues = {
	fileName: null,
	name: "",
	kind: "other",
	organizationId: "",
	sharedToChildOrganizations: false,
};

const FILE_FORMAT_MESSAGE = "この形相談には対応していません（.txt、.md、.pdf）";

export default function ReferenceDocumentNewPage({
	tenantSlug,
	permissions,
}: ReferenceDocumentNewPageProps) {
	const canManage = permissions.includes("manageReferenceDocuments");
	const manageable = useManageableReferenceDocumentOrganizations(canManage);
	const previousDocuments = useReferenceDocumentPreviousVersions(canManage);
	const [values, setValues] =
		useState<ReferenceDocumentFormValues>(EMPTY_VALUES);
	const [text, setText] = useState<string | null>(null);
	const [contentType, setContentType] =
		useState<ReferenceDocumentContentType | null>(null);
	const [errors, setErrors] = useState<ReferenceDocumentFormErrors>({});
	const [busy, setBusy] = useState(false);
	const selectionGeneration = useRef(0);
	const listHref = `/t/${tenantSlug}/reference-documents`;
	if (!canManage)
		return (
			<>
				<PageHeading title="資料を登録" />
				<Alert>この画面を見る権限がありません</Alert>
			</>
		);
	if (manageable.status === "failed" || previousDocuments.status === "failed")
		return (
			<>
				<PageHeading title="資料を登録" />
				<Alert>組織を読み込めませんでした</Alert>
			</>
		);
	if (manageable.status === "loading" || previousDocuments.status === "loading")
		return <p>読み込み中</p>;
	const onFileSelected = (file: File) => {
		const generation = selectionGeneration.current + 1;
		selectionGeneration.current = generation;
		if (isReferenceDocumentPdfFile(file.name)) {
			onPdfSelected(file, generation);
			return;
		}
		const type = referenceDocumentContentTypeOf(file.name);
		if (type === null) {
			setText(null);
			setContentType(null);
			setValues((current) => ({ ...current, fileName: file.name }));
			setErrors({ file: FILE_FORMAT_MESSAGE });
			return;
		}
		setValues((current) => ({
			...current,
			fileName: file.name,
			name: referenceDocumentNameAfterFileSelected({
				currentName: current.name,
				previousFileName: current.fileName,
				fileName: file.name,
			}),
		}));
		file
			.text()
			.then((content) => {
				if (selectionGeneration.current !== generation) return;
				setText(content);
				setContentType(type);
				setErrors((current) => ({ ...current, file: undefined }));
			})
			.catch(() => {
				if (selectionGeneration.current === generation)
					setErrors({ file: "ファイルを読み込めませんでした" });
			});
	};
	const onPdfSelected = (file: File, generation: number) => {
		setText(null);
		setContentType(null);
		setErrors((current) => ({ ...current, file: undefined }));
		setValues((current) => ({
			...current,
			fileName: file.name,
			name: referenceDocumentNameAfterFileSelected({
				currentName: current.name,
				previousFileName: current.fileName,
				fileName: file.name,
			}),
		}));
		file
			.arrayBuffer()
			.then((data) => extractPdfText(data))
			.then((extraction) => {
				if (selectionGeneration.current !== generation) return;
				if (!extraction.ok) {
					setErrors({ file: pdfErrorMessageOf(extraction.reason) });
					return;
				}
				setText(extraction.text);
				setContentType("text/plain");
				setErrors((current) => ({ ...current, file: undefined }));
			})
			.catch(() => {
				if (selectionGeneration.current === generation)
					setErrors({ file: "PDF を読み込めませんでした" });
			});
	};
	const submit = () => {
		const nextErrors: ReferenceDocumentFormErrors = {};
		if (values.name.trim() === "") nextErrors.name = "資料名を入力してください";
		if (values.organizationId === "")
			nextErrors.organizationId = "組織を選んでください";
		if (text === null || contentType === null)
			nextErrors.file = "ファイルを選んでください";
		if (Object.keys(nextErrors).length > 0) {
			setErrors(nextErrors);
			return;
		}
		if (text === null || contentType === null) return;
		setBusy(true);
		setErrors({});
		createReferenceDocument({
			name: values.name.trim(),
			previousReferenceDocumentId: values.previousReferenceDocumentId ?? null,
			version: values.version?.trim() || null,
			issuingDepartment: values.issuingDepartment?.trim() || null,
			lastUpdatedAt: values.lastUpdatedAt?.trim() || null,
			url: values.url?.trim() || null,
			kind: values.kind,
			organizationId: values.organizationId,
			sharedToChildOrganizations: values.sharedToChildOrganizations,
			contentType,
			text,
		})
			.then(() => navigateInApp(listHref))
			.catch((error: unknown) => {
				const code = error instanceof ApiError ? error.code : null;
				setErrors(errorsOf(code));
			})
			.finally(() => setBusy(false));
	};
	return (
		<>
			<PageHeading title="資料を登録" />
			<ReferenceDocumentForm
				referenceDocuments={
					previousDocuments.status === "ready"
						? previousDocuments.documents
						: []
				}
				values={values}
				organizations={
					manageable.status === "ready" ? manageable.organizations : []
				}
				errors={errors}
				busy={busy}
				onChange={(changed) =>
					setValues((current) => ({ ...current, ...changed }))
				}
				onFileSelected={onFileSelected}
				onSubmit={submit}
				onCancel={() => navigateInApp(listHref)}
			/>
		</>
	);
}

const pdfErrorMessageOf = (reason: "unreadable" | "noText"): string =>
	reason === "noText"
		? "PDF から文字を取り出せませんでした（文字のない PDF は登録できません）"
		: "PDF を読み込めませんでした";

const errorsOf = (code: string | null): ReferenceDocumentFormErrors => {
	switch (code) {
		case "nameConflict":
			return { name: "同じ名前の資料があります" };
		case "organizationNotFound":
			return { organizationId: "この組織には資料を登録できません" };
		case "emptyDocument":
			return { file: "ファイルに本文がありません" };
		case "payloadTooLarge":
			return { file: "ファイルが大きすぎます（1,000,000 バイトまで）" };
		case "unsupportedContentType":
			return { file: FILE_FORMAT_MESSAGE };
		case "aiUnavailable":
			return { general: "AI が使えないため、資料を登録できませんでした" };
		case "aiDailyLimit":
			return {
				general:
					"AI の本日の利用量の上限に達したため、資料を登録できませんでした。1 日の利用量は日本時間の毎日 9:00 にリセットされます。設定や利用状況によっては、その後も AI を利用できない場合があります",
			};
		default:
			return { general: "資料を登録できませんでした" };
	}
};

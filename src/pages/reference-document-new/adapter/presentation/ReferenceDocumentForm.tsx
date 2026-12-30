import { Button, Input, Label } from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import "./ReferenceDocumentForm.css";
import { REFERENCE_DOCUMENT_FILE_ACCEPT } from "../../domain/referenceDocumentFile";

export type ReferenceDocumentFormKind =
	| "internalPolicy"
	| "officialPage"
	| "other"
	| "estimate"
	| "procedure"
	| "venue"
	| "price"
	| "guide"
	| "catalog";

export const REFERENCE_DOCUMENT_FORM_KIND_OPTIONS: readonly {
	value: ReferenceDocumentFormKind;
	label: string;
}[] = [
	{ value: "internalPolicy", label: "社内の規程" },
	{ value: "officialPage", label: "公式のページ" },
	{ value: "other", label: "その他" },
	{ value: "estimate", label: "見積もり" },
	{ value: "procedure", label: "手順" },
	{ value: "venue", label: "会場" },
	{ value: "price", label: "料金" },
	{ value: "guide", label: "案内" },
	{ value: "catalog", label: "カタログ" },
];

export type ReferenceDocumentFormValues = {
	previousReferenceDocumentId?: string | null;
	version?: string;
	issuingDepartment?: string;
	lastUpdatedAt?: string;
	url?: string;
	fileName: string | null;
	name: string;
	kind: ReferenceDocumentFormKind;
	organizationId: string;
	sharedToChildOrganizations: boolean;
};

export type ReferenceDocumentFormErrors = Partial<
	Record<"file" | "name" | "organizationId" | "general", string>
>;

export type ReferenceDocumentFormProps = {
	referenceDocuments?: readonly {
		id: string;
		name: string;
		organizationId: string;
	}[];
	values: ReferenceDocumentFormValues;
	organizations: readonly { id: string; name: string }[];
	errors: ReferenceDocumentFormErrors;
	busy: boolean;
	onChange: (values: Partial<ReferenceDocumentFormValues>) => void;
	onFileSelected: (file: File) => void;
	onSubmit: () => void;
	onCancel: () => void;
};

export default function ReferenceDocumentForm({
	referenceDocuments = [],
	values,
	organizations,
	errors,
	busy,
	onChange,
	onFileSelected,
	onSubmit,
	onCancel,
}: ReferenceDocumentFormProps) {
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit();
			}}
			className="form-stack reference-document-form"
		>
			<fieldset
				className="reference-document-drop"
				onDragOver={(event) => event.preventDefault()}
				onDrop={(event) => {
					event.preventDefault();
					const file = event.dataTransfer.files[0];
					if (file && !busy) onFileSelected(file);
				}}
			>
				<label htmlFor="reference-document-file">
					<span className="reference-document-drop-title">
						テキストのファイルをドロップ、またはファイルを選ぶ
					</span>
					<span className="reference-document-drop-formats">
						.txt、.md、.pdf
					</span>
				</label>
				<input
					id="reference-document-file"
					className="reference-document-file-input"
					type="file"
					accept={REFERENCE_DOCUMENT_FILE_ACCEPT}
					disabled={busy}
					onChange={(event) => {
						const file = event.currentTarget.files?.[0];
						if (file) onFileSelected(file);
					}}
				/>
			</fieldset>
			{values.fileName !== null ? <p>{values.fileName}</p> : null}
			{errors.file ? <p role="alert">{errors.file}</p> : null}
			<Label htmlFor="reference-document-name">資料名</Label>
			<Input
				id="reference-document-name"
				value={values.name}
				maxLength={100}
				disabled={busy}
				onChange={(event) => onChange({ name: event.currentTarget.value })}
			/>
			{errors.name ? <p role="alert">{errors.name}</p> : null}
			<Label htmlFor="reference-document-version">版</Label>
			<Input
				id="reference-document-version"
				value={values.version ?? ""}
				disabled={busy}
				onChange={(event) => onChange({ version: event.currentTarget.value })}
			/>
			<Label htmlFor="reference-document-issuer">発行部署</Label>
			<Input
				id="reference-document-issuer"
				value={values.issuingDepartment ?? ""}
				disabled={busy}
				onChange={(event) =>
					onChange({ issuingDepartment: event.currentTarget.value })
				}
			/>
			<Label htmlFor="reference-document-updated">最終更新日</Label>
			<Input
				id="reference-document-updated"
				type="date"
				value={values.lastUpdatedAt ?? ""}
				disabled={busy}
				onChange={(event) =>
					onChange({ lastUpdatedAt: event.currentTarget.value })
				}
			/>
			<Label htmlFor="reference-document-url">ホームページの URL</Label>
			<Input
				id="reference-document-url"
				type="url"
				value={values.url ?? ""}
				disabled={busy}
				onChange={(event) => onChange({ url: event.currentTarget.value })}
			/>
			<Label htmlFor="reference-document-kind">種類</Label>
			<select
				id="reference-document-kind"
				value={values.kind}
				disabled={busy}
				onChange={(event) =>
					onChange({
						kind: event.currentTarget.value as ReferenceDocumentFormKind,
					})
				}
			>
				{REFERENCE_DOCUMENT_FORM_KIND_OPTIONS.map((option) => (
					<option key={option.value} value={option.value}>
						{option.label}
					</option>
				))}
			</select>
			<Label htmlFor="reference-document-organization">見られる組織</Label>
			<select
				id="reference-document-organization"
				value={values.organizationId}
				disabled={busy}
				onChange={(event) =>
					onChange({
						organizationId: event.currentTarget.value,
						previousReferenceDocumentId: null,
					})
				}
			>
				<option value="">選択してください</option>
				{organizations.map((organization) => (
					<option key={organization.id} value={organization.id}>
						{organization.name}
					</option>
				))}
			</select>
			<Label htmlFor="reference-document-previous">前の版</Label>
			<select
				id="reference-document-previous"
				value={values.previousReferenceDocumentId ?? ""}
				disabled={busy}
				onChange={(event) =>
					onChange({
						previousReferenceDocumentId: event.currentTarget.value || null,
					})
				}
			>
				<option value="">なし</option>
				{referenceDocuments
					.filter(
						(document) => document.organizationId === values.organizationId,
					)
					.map((document) => (
						<option key={document.id} value={document.id}>
							{document.name}
						</option>
					))}
			</select>
			{errors.organizationId ? (
				<p role="alert">{errors.organizationId}</p>
			) : null}
			<label className="reference-document-share">
				<input
					type="checkbox"
					checked={values.sharedToChildOrganizations}
					disabled={busy}
					onChange={(event) =>
						onChange({
							sharedToChildOrganizations: event.currentTarget.checked,
						})
					}
				/>{" "}
				子組織にも共有
			</label>
			{errors.general ? <p role="alert">{errors.general}</p> : null}
			<div className="reference-document-actions">
				<Button
					type="button"
					variant="secondary"
					disabled={busy}
					onClick={onCancel}
				>
					キャンセル
				</Button>
				<Button type="submit" disabled={busy}>
					資料を登録
				</Button>
			</div>
		</form>
	);
}

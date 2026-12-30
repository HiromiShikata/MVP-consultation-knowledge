import { useState } from "react";
import { Alert, Button, Label, Table } from "../../../../components/ui";
import { CsvFormatGuide } from "../../../../components/ui/CsvFormatGuide";
import "../../../../components/ui/file-picker.css";
import "../../../../components/ui/form-stack.css";
import {
	ORGANIZATION_CSV_COLUMNS,
	ORGANIZATION_CSV_SAMPLE_ROWS,
	organizationCsvSampleText,
} from "../../../../domain/entity/OrganizationCsvRow";
import type { OrganizationCsvResult } from "../repository/useOrganizations";

export type OrganizationCsvImportFormProps = {
	busy: boolean;
	errorMessage: string | null;
	result: OrganizationCsvResult | null;
	onSubmit: (csvText: string) => void;
};

export default function OrganizationCsvImportForm({
	busy,
	errorMessage,
	result,
	onSubmit,
}: OrganizationCsvImportFormProps) {
	const [csvText, setCsvText] = useState("");
	return (
		<form
			className="form-stack"
			aria-label="組織の一括登録"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit(csvText);
			}}
		>
			<CsvFormatGuide
				columns={ORGANIZATION_CSV_COLUMNS}
				sampleRows={ORGANIZATION_CSV_SAMPLE_ROWS}
				sampleCsvText={organizationCsvSampleText()}
				sampleFileName="organizations-sample.csv"
			/>
			<Label htmlFor="organization-csv-file">CSV ファイル</Label>
			<label className="file-picker" htmlFor="organization-csv-file">
				CSV ファイルを選ぶ
				<input
					id="organization-csv-file"
					className="file-picker-input"
					type="file"
					accept=".csv,text/csv"
					onChange={(event) => {
						const file = event.target.files?.[0];
						if (file) void file.text().then(setCsvText);
					}}
				/>
			</label>
			<Label htmlFor="organization-csv-text">CSV の内容</Label>
			<textarea
				id="organization-csv-text"
				rows={8}
				value={csvText}
				onChange={(event) => setCsvText(event.target.value)}
			/>
			{errorMessage && <Alert>{errorMessage}</Alert>}
			{result?.ok && (
				<p role="status">{result.importedCount}組織を登録しました</p>
			)}
			{result && !result.ok && (
				<Table>
					<thead>
						<tr>
							<th scope="col">行</th>
							<th scope="col">内容</th>
						</tr>
					</thead>
					<tbody>
						{result.errors.map((error) => (
							<tr key={`${error.line}-${error.message}`}>
								<td>{error.line}</td>
								<td>{error.message}</td>
							</tr>
						))}
					</tbody>
				</Table>
			)}
			<Button type="submit" disabled={busy || csvText.trim() === ""}>
				一括登録
			</Button>
		</form>
	);
}

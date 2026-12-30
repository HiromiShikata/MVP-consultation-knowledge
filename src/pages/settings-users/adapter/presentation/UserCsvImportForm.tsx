import { useState } from "react";
import { Alert, Button, Label, Table } from "../../../../components/ui";
import "../../../../components/ui/file-picker.css";
import "../../../../components/ui/form-stack.css";
import { CsvFormatGuide } from "../../../../components/ui/CsvFormatGuide";
import {
	USER_CSV_COLUMNS,
	USER_CSV_SAMPLE_ROWS,
} from "../../../../domain/entity/UserCsvRow";
import type { CsvLineError, UserCsvResult } from "../repository/useUsers";

export type UserCsvImportFormProps = {
	busy: boolean;
	errorMessage: string | null;
	lineErrors: readonly CsvLineError[];
	result: UserCsvResult | null;
	invitationUrlOf: (invitationPath: string) => string;
	onSubmit: (csvText: string) => void;
};

export default function UserCsvImportForm({
	busy,
	errorMessage,
	lineErrors,
	result,
	invitationUrlOf,
	onSubmit,
}: UserCsvImportFormProps) {
	const [csvText, setCsvText] = useState("");
	return (
		<>
			<form
				className="form-stack"
				aria-label="利用者の一括登録"
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit(csvText);
				}}
			>
				<CsvFormatGuide
					columns={[...USER_CSV_COLUMNS, "役職（任意）", "経験開始年（任意）"]}
					sampleRows={USER_CSV_SAMPLE_ROWS.map((row) => [...row, "", ""])}
					sampleCsvText={
						[
							[...USER_CSV_COLUMNS, "役職", "経験開始年"],
							...USER_CSV_SAMPLE_ROWS.map((row) => [...row, "", ""]),
						]
							.map((row) => row.join(","))
							.join("\n") + "\n"
					}
					sampleFileName="users-sample.csv"
				/>
				<Label htmlFor="user-csv-file">CSV ファイル</Label>
				<label className="file-picker" htmlFor="user-csv-file">
					CSV ファイルを選ぶ
					<input
						id="user-csv-file"
						className="file-picker-input"
						type="file"
						accept=".csv,text/csv"
						onChange={(event) => {
							const file = event.target.files?.[0];
							if (file) void file.text().then(setCsvText);
						}}
					/>
				</label>
				<Label htmlFor="user-csv-text">CSV の内容</Label>
				<textarea
					id="user-csv-text"
					rows={8}
					value={csvText}
					onChange={(event) => setCsvText(event.target.value)}
				/>
				{errorMessage && <Alert>{errorMessage}</Alert>}
				{lineErrors.length > 0 && (
					<Table>
						<thead>
							<tr>
								<th scope="col">行</th>
								<th scope="col">内容</th>
							</tr>
						</thead>
						<tbody>
							{lineErrors.map((error) => (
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
			{result && (
				<section aria-label="登録結果">
					<p role="status">
						{result.createdCount}名を登録、{result.updatedCount}名を更新しました
					</p>
					<Table>
						<thead>
							<tr>
								<th scope="col">メール</th>
								<th scope="col">招待リンク</th>
							</tr>
						</thead>
						<tbody>
							{result.invitationPaths.map((item) => (
								<tr key={item.email}>
									<td>{item.email}</td>
									<td>
										<code>{invitationUrlOf(item.invitationPath)}</code>
									</td>
								</tr>
							))}
						</tbody>
					</Table>
				</section>
			)}
		</>
	);
}

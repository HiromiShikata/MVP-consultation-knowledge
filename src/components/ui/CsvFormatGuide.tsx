import "./csv-format-guide.css";
import "./responsive-table.css";

export type CsvFormatGuideProps = {
	columns: readonly string[];
	sampleRows: ReadonlyArray<readonly string[]>;
	sampleCsvText: string;
	sampleFileName: string;
};

export function CsvFormatGuide({
	columns,
	sampleRows,
	sampleCsvText,
	sampleFileName,
}: CsvFormatGuideProps) {
	return (
		<section aria-label="CSV の形式" className="csv-format-guide">
			<table className="ui-table responsive-table">
				<thead>
					<tr>
						{columns.map((column) => (
							<th scope="col" key={column}>
								{column}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{sampleRows.map((row) => (
						<tr key={row.join(",")}>
							{row.map((cell, index) => (
								<td key={columns[index]} data-label={columns[index]}>
									{cell}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
			<a
				className="ui-button ui-button-secondary"
				href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleCsvText)}`}
				download={sampleFileName}
			>
				記入例のファイルをダウンロード
			</a>
		</section>
	);
}

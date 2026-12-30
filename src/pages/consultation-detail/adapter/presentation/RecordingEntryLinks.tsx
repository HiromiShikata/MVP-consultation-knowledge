import type { RecordingEntry } from "../../domain/recordingEntry";

export type RecordingEntryLinksProps = {
	entry: RecordingEntry | null;
};

export default function RecordingEntryLinks({
	entry,
}: RecordingEntryLinksProps) {
	if (entry === null) return null;
	if (entry.kind === "consent")
		return (
			<nav aria-label="記録の入口" className="recording-entry-links">
				<a className="ui-button ui-button-secondary" href={entry.consentHref}>
					同意の確認へ
				</a>
			</nav>
		);
	return (
		<nav aria-label="記録の入口" className="recording-entry-links">
			<a className="ui-button ui-button-primary" href={entry.recordHref}>
				記録を始める
			</a>
			<a className="ui-button ui-button-secondary" href={entry.uploadHref}>
				ファイルを登録
			</a>
		</nav>
	);
}

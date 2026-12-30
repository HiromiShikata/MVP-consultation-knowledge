import { Alert, Button, ProgressBar } from "../../../../components/ui";
import type { UploadViewModel } from "../../domain/uploadView";
import "./UploadView.css";

export default function UploadView(props: UploadViewModel) {
	const busy = props.phase === "uploading" || props.phase === "transcribing";
	return (
		<div className="upload-page" aria-busy={props.phase === "loading"}>
			<header>
				<h1>記録ファイルの登録</h1>
				<p>{props.title}</p>
			</header>

			{props.phase === "forbidden" && <p>この画面を見る権限がありません</p>}
			{props.phase === "notFound" && <p>相談が見つかりません</p>}
			{props.phase === "notRecording" && (
				<p>この相談はすでに記録を登録しています</p>
			)}
			{props.phase === "consentMissing" && (
				<Alert>
					<p>同意していない方がいるため、登録できません</p>
					<a href={props.consentHref}>同意の確認へ</a>
				</Alert>
			)}

			{(props.phase === "ready" ||
				props.phase === "selected" ||
				busy ||
				props.phase === "failed" ||
				props.phase === "done") && (
				<section aria-label="録画・録音ファイル">
					<label className="upload-drop">
						<span>ファイルをここにドロップ</span>
						<span>音声 .wav、.m4a、.mp3、.mp4 最大 2 GB</span>
						<span className="upload-pick">ファイルを選ぶ</span>
						<input
							type="file"
							accept=".wav,.m4a,.mp3,.mp4,audio/*,video/mp4"
							disabled={busy}
							onChange={(event) => {
								const file = event.currentTarget.files?.[0];
								if (file) props.onSelectFile(file);
							}}
						/>
					</label>
					{props.fileName && (
						<p>
							{props.fileName} {props.fileSizeText}
						</p>
					)}
					{busy && (
						<ProgressBar
							label="登録の進み具合"
							value={props.progressPercent}
							max={100}
							valueText={
								props.phase === "transcribing"
									? "文字起こし中"
									: `${props.progressPercent}%`
							}
							remainingText={props.progressText}
						/>
					)}
				</section>
			)}

			{props.errorMessage && <Alert>{props.errorMessage}</Alert>}
			{props.phase === "failed" && <p>再試行できます</p>}

			{(props.phase === "ready" ||
				props.phase === "selected" ||
				props.phase === "uploading" ||
				props.phase === "failed") && (
				<div className="upload-actions">
					<Button variant="secondary" onClick={props.onCancel}>
						キャンセル
					</Button>
					<Button
						onClick={props.onSubmit}
						disabled={props.phase !== "selected" && props.phase !== "failed"}
					>
						登録を完了
					</Button>
				</div>
			)}
		</div>
	);
}

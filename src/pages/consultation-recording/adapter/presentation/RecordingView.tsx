import { Alert, Badge, Button } from "../../../../components/ui";
import type { RecordingViewModel } from "../../domain/recordingView";
import "./RecordingView.css";

export default function RecordingView(props: RecordingViewModel) {
	const recording =
		props.phase === "recording" ||
		props.phase === "paused" ||
		props.phase === "finishing";
	return (
		<div className="recording-page" aria-busy={props.phase === "loading"}>
			<header className="recording-heading">
				<h1>{props.title || "相談の記録"}</h1>
				{recording && (
					<Badge tone={props.phase === "paused" ? "neutral" : "danger"}>
						{props.phase === "paused" ? "一時停止" : "録画・録音中"}
					</Badge>
				)}
			</header>

			{props.phase === "forbidden" && <p>この画面を見る権限がありません</p>}
			{props.phase === "notFound" && <p>相談が見つかりません</p>}
			{props.phase === "consentMissing" && (
				<Alert>
					<p>同意していない方がいるため、記録を始められません</p>
					<a href={props.consentHref}>同意の確認へ</a>
				</Alert>
			)}
			{props.phase === "notRecording" && (
				<p>
					<a href={props.detailHref}>相談の詳細へ</a>
				</p>
			)}

			{(props.phase === "ready" || props.phase === "starting") && (
				<Button onClick={props.onStart} disabled={props.phase === "starting"}>
					{props.phase === "starting" ? "準備中" : "記録を始める"}
				</Button>
			)}

			{recording && (
				<section aria-label="記録" className="recording-controls">
					<strong className="recording-time">{props.elapsedText}</strong>
					<div>
						{props.phase === "paused" ? (
							<Button variant="secondary" onClick={props.onResume}>
								再開
							</Button>
						) : (
							<Button
								variant="secondary"
								onClick={props.onPause}
								disabled={props.phase === "finishing"}
							>
								一時停止
							</Button>
						)}
						<Button
							variant="danger-outline"
							onClick={props.onFinish}
							disabled={props.phase === "finishing"}
						>
							{props.phase === "finishing" ? "終えています" : "記録を終える"}
						</Button>
					</div>
					<p>送信待ち {props.pendingCount} 件</p>
					{props.failedCount > 0 && (
						<p>送信できていません（{props.failedCount} 件）</p>
					)}
				</section>
			)}

			{props.phase === "interrupted" && (
				<Alert>
					<p>記録が中断されました</p>
					<p>送信待ち {props.pendingCount} 件</p>
					<Button onClick={props.onFinish}>記録を終える</Button>
				</Alert>
			)}

			{props.phase === "finished" && <p>記録を終えました</p>}
			{props.phase === "transcribing" && <p>文字起こし中</p>}

			{props.phase === "failed" && (
				<Alert>
					<p>{props.errorMessage ?? "処理できませんでした"}</p>
					<p>送信待ち {props.pendingCount} 件</p>
					<Button variant="secondary" onClick={props.onRetry}>
						再試行
					</Button>
					<Button onClick={props.onFinish}>記録を終える</Button>
				</Alert>
			)}

			{recording && props.errorMessage && <Alert>{props.errorMessage}</Alert>}

			{recording && (
				<div className="recording-grid">
					<section aria-label="記録中の画面">
						<h2>記録中の画面</h2>
						{props.previewUrl ? (
							<img src={props.previewUrl} alt="記録中の画面" />
						) : (
							<p>画面はまだ記録されていません</p>
						)}
					</section>
					<section aria-label="文字起こし">
						<h2>文字起こし ライブ</h2>
						{props.passages.length === 0 ? (
							<p>発言はまだありません</p>
						) : (
							<ol className="recording-passages">
								{props.passages.map((passage) => (
									<li key={passage.id}>
										<span>{passage.timeLabel}</span>
										<strong>{passage.speakerName ?? "話者未設定"}</strong>
										<span>{passage.text}</span>
									</li>
								))}
							</ol>
						)}
					</section>
				</div>
			)}

			{props.participants.length > 0 && (
				<p className="recording-participants">
					同CSV列者: {props.participants.join("、")}
				</p>
			)}
		</div>
	);
}

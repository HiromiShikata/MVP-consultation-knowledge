import { type CSSProperties, useEffect, useRef, useState } from "react";
import "./RecordingPanel.css";
import {
	chunkStartsOf,
	formatClock,
	locateTime,
	totalSecondsOf,
} from "./recordingTimeline";

export type RecordingPanelProps = {
	// Chunk i (from 0) holds the recording from i times its chunk length, in order.
	audioSrcs: readonly string[];
	captionTextOf: (chunkIndex: number) => string;
	// A time on the whole recording, in seconds.
	seekSeconds: number | null;
	screenSrc: string | null;
};

// Length of a chunk until its metadata has loaded; every chunk but the last is this long.
const ASSUMED_CHUNK_SECONDS = 60;

export default function RecordingPanel({
	audioSrcs,
	captionTextOf,
	seekSeconds,
	screenSrc,
}: RecordingPanelProps) {
	const audio = useRef<HTMLAudioElement | null>(null);
	const [durations, setDurations] = useState<(number | null)[]>(() =>
		audioSrcs.map(() => null),
	);
	const [chunkIndex, setChunkIndex] = useState(0);
	const [offsetSeconds, setOffsetSeconds] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [loadFailed, setLoadFailed] = useState(false);
	const [loadAttempt, setLoadAttempt] = useState(0);
	const pendingOffset = useRef<number | null>(null);
	const pendingPlay = useRef(false);

	const known = durations.map((duration) => duration ?? ASSUMED_CHUNK_SECONDS);
	const allKnown = durations.every((duration) => duration !== null);
	const starts = chunkStartsOf(known);
	const totalSeconds = allKnown ? totalSecondsOf(known) : null;
	const positionSeconds = (starts[chunkIndex] ?? 0) + offsetSeconds;
	const captionsSrc = `data:text/vtt;charset=utf-8,${encodeURIComponent(captionTextOf(chunkIndex))}`;
	const progressPercent =
		totalSeconds === null || totalSeconds === 0
			? 0
			: (Math.min(positionSeconds, totalSeconds) / totalSeconds) * 100;

	// The length of every chunk, read from its metadata before any of them plays.
	useEffect(() => {
		const probes = audioSrcs.map((src, index) => {
			const probe = new Audio();
			probe.preload = "metadata";
			probe.onloadedmetadata = () =>
				setDurations((current) =>
					current.map((value, position) =>
						position === index ? probe.duration : value,
					),
				);
			probe.onerror = () => setLoadFailed(true);
			probe.src = src;
			return probe;
		});
		return () => {
			for (const probe of probes) {
				probe.onloadedmetadata = null;
				probe.onerror = null;
				probe.src = "";
			}
		};
	}, [audioSrcs, loadAttempt]);

	const retryLoad = () => {
		setLoadFailed(false);
		setLoadAttempt((attempt) => attempt + 1);
		audio.current?.load();
	};

	const seekTo = (seconds: number) => {
		const target = locateTime(known, seconds);
		setOffsetSeconds(target.offsetSeconds);
		if (target.index === chunkIndex) {
			if (audio.current !== null)
				audio.current.currentTime = target.offsetSeconds;
			return;
		}
		pendingOffset.current = target.offsetSeconds;
		setChunkIndex(target.index);
	};

	// Only a new passage time moves the playback; re-renders and durations loading do not.
	const appliedSeek = useRef<number | null>(null);
	useEffect(() => {
		if (seekSeconds === null || seekSeconds === appliedSeek.current) return;
		appliedSeek.current = seekSeconds;
		seekTo(seekSeconds);
	});

	const togglePlay = () => {
		const element = audio.current;
		if (element === null) return;
		if (playing) {
			element.pause();
			setPlaying(false);
			return;
		}
		setPlaying(true);
		const started = element.play();
		if (started !== undefined) started.catch(() => setPlaying(false));
	};

	return (
		<div className="recording-panel">
			<div className="recording-screen-frame">
				{screenSrc === null ? (
					<span className="recording-screen-empty">画面なし</span>
				) : (
					<img
						className="recording-screen"
						src={screenSrc}
						alt="選んだ発言の時の画面"
					/>
				)}
			</div>
			<div className="recording-player">
				<button
					type="button"
					className="recording-player-button"
					aria-label={playing ? "停止" : "再生"}
					onClick={togglePlay}
				>
					<span aria-hidden="true">{playing ? "■" : "▶"}</span>
				</button>
				<input
					className="recording-player-slider"
					type="range"
					aria-label="録音全体の位置"
					min={0}
					max={totalSeconds ?? 0}
					step={1}
					value={Math.min(positionSeconds, totalSeconds ?? 0)}
					style={
						{ "--recording-progress": `${progressPercent}%` } as CSSProperties
					}
					onChange={(event) => seekTo(Number(event.target.value))}
				/>
				{loadFailed ? (
					<div className="recording-player-error" role="alert">
						<span>音声を読み込めませんでした</span>
						<button
							type="button"
							className="recording-player-retry"
							onClick={retryLoad}
						>
							もう一度読み込む
						</button>
					</div>
				) : (
					<span className="recording-player-time">
						{formatClock(positionSeconds)} /{" "}
						{totalSeconds === null ? (
							<span className="recording-player-loading">長さを読み込み中</span>
						) : (
							formatClock(Math.ceil(totalSeconds))
						)}
					</span>
				)}
			</div>
			<audio
				ref={audio}
				preload="metadata"
				src={audioSrcs[chunkIndex]}
				onLoadedMetadata={() => {
					const element = audio.current;
					if (element === null) return;
					if (pendingOffset.current !== null) {
						element.currentTime = pendingOffset.current;
						pendingOffset.current = null;
					}
					if (pendingPlay.current) {
						pendingPlay.current = false;
						element.play().catch(() => setPlaying(false));
					}
				}}
				onTimeUpdate={() => {
					if (audio.current !== null)
						setOffsetSeconds(audio.current.currentTime);
				}}
				onEnded={() => {
					if (chunkIndex + 1 < audioSrcs.length) {
						pendingPlay.current = true;
						setOffsetSeconds(0);
						setChunkIndex(chunkIndex + 1);
						return;
					}
					setPlaying(false);
				}}
				onError={() => setLoadFailed(true)}
				onPause={() => setPlaying(false)}
				onPlay={() => setPlaying(true)}
			>
				<track kind="captions" srcLang="ja" src={captionsSrc} default />
			</audio>
		</div>
	);
}

import { useEffect, useState } from "react";

export type MicrophoneLevel =
	{ status: "detecting"; level: number } | { status: "unavailable" };

export function useMicrophoneLevel(enabled: boolean): MicrophoneLevel {
	const [state, setState] = useState<MicrophoneLevel>({
		status: "detecting",
		level: 0,
	});
	useEffect(() => {
		if (!enabled) return;
		let stopped = false;
		let frame = 0;
		let context: AudioContext | null = null;
		let stream: MediaStream | null = null;
		const stop = () => {
			stopped = true;
			cancelAnimationFrame(frame);
			for (const track of stream?.getTracks() ?? []) {
				track.stop();
			}
			void context?.close();
		};
		navigator.mediaDevices
			.getUserMedia({ audio: true })
			.then((mediaStream) => {
				if (stopped) {
					for (const track of mediaStream.getTracks()) {
						track.stop();
					}
					return;
				}
				stream = mediaStream;
				context = new AudioContext();
				const analyser = context.createAnalyser();
				context.createMediaStreamSource(mediaStream).connect(analyser);
				const samples = new Uint8Array(analyser.fftSize);
				const tick = () => {
					analyser.getByteTimeDomainData(samples);
					const peak = samples.reduce(
						(max, value) => Math.max(max, Math.abs(value - 128)),
						0,
					);
					setState({
						status: "detecting",
						level: Math.min(100, Math.round((peak / 128) * 100)),
					});
					frame = requestAnimationFrame(tick);
				};
				tick();
			})
			.catch(() => {
				if (!stopped) setState({ status: "unavailable" });
			});
		return stop;
	}, [enabled]);
	return state;
}

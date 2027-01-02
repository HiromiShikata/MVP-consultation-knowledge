export type TenantUsageResponse = {
	utcMonth: string;
	recordingSeconds: number;
	questionCount: number;
	limit: { recordingSeconds: number; questionCount: number };
	resetAtIso: string;
};

export type UsageMeter = {
	label: string;
	value: number;
	max: number;
	valueText: string;
	remainingText: string;
};

export type UsageView = {
	recording: UsageMeter;
	question: UsageMeter;
	resetText: string;
};

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export const formatDuration = (seconds: number): string => {
	const minutes = Math.max(0, Math.floor(seconds / 60));
	const hours = Math.floor(minutes / 60);
	const restMinutes = minutes % 60;
	return hours > 0 ? `${hours} 時間 ${restMinutes} 分` : `${restMinutes} 分`;
};

const formatCount = (count: number): string => `${count} 回`;

const meterOf = (
	label: string,
	used: number,
	limit: number,
	format: (value: number) => string,
): UsageMeter => {
	const remaining = Math.max(0, limit - used);
	return {
		label,
		value: used,
		max: limit,
		valueText: `${format(used)} / ${format(limit)}`,
		remainingText:
			remaining === 0 ? "上限に達しました" : `残り ${format(remaining)}`,
	};
};

export const resetTextOf = (resetAtIso: string): string => {
	const jst = new Date(Date.parse(resetAtIso) + JST_OFFSET_MS);
	return `${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日 ${jst.getUTCHours()}時（日本時間）`;
};

export const usageViewOf = (usage: TenantUsageResponse): UsageView => ({
	recording: meterOf(
		"録音時間",
		usage.recordingSeconds,
		usage.limit.recordingSeconds,
		formatDuration,
	),
	question: meterOf(
		"質問の回数",
		usage.questionCount,
		usage.limit.questionCount,
		formatCount,
	),
	resetText: resetTextOf(usage.resetAtIso),
});

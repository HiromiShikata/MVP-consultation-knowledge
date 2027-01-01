import UsagePanel from "./UsagePanel";

const meta = {
	component: UsagePanel,
};
export default meta;
export const Normal = {
	args: {
		view: {
			recording: {
				label: "録音時間",
				value: 9 * 3600 + 20 * 60,
				max: 10 * 3600,
				valueText: "9 時間 20 分 / 10 時間 0 分",
				remainingText: "残り 39 分",
			},
			question: {
				label: "質問の回数",
				value: 42,
				max: 100,
				valueText: "42 回 / 100 回",
				remainingText: "残り 58 回",
			},
			resetText: "2月1日 9時（日本時間）",
		},
	},
};
export const LimitReached = {
	args: {
		view: {
			recording: {
				label: "録音時間",
				value: 10 * 3600,
				max: 10 * 3600,
				valueText: "10 時間 0 分 / 10 時間 0 分",
				remainingText: "上限に達しました",
			},
			question: {
				label: "質問の回数",
				value: 100,
				max: 100,
				valueText: "100 回 / 100 回",
				remainingText: "上限に達しました",
			},
			resetText: "2月1日 9時（日本時間）",
		},
	},
};

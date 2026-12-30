import { LabelValueList } from "./index";

const meta = { component: LabelValueList };
export default meta;
export const Default = {
	args: {
		items: [
			{ label: "月額", value: "33,000円（税込）" },
			{ label: "相談時間", value: "30 時間 / 月" },
			{ label: "現在の契約期間", value: "2026年12月1日〜2026年12月31日" },
			{
				label: "役務の内容と分量",
				value: "相談の記録・30 時間 / 月、利用者数の上限なし",
			},
		],
	},
};

import { CsvFormatGuide } from "./CsvFormatGuide";

const meta = { component: CsvFormatGuide };
export default meta;
export const UserColumns = {
	args: {
		columns: ["氏名", "メール", "所属の組織名", "ロール名"],
		sampleRows: [
			["例 次郎", "jiro@example.com", "業務支援部", "閲覧のみ"],
			["例 花子", "hanako@example.com", "業務支援部", "閲覧のみ"],
		],
		sampleCsvText:
			"氏名,メール,所属の組織名,ロール名\n例 次郎,jiro@example.com,業務支援部,閲覧のみ\n",
		sampleFileName: "users-sample.csv",
	},
};

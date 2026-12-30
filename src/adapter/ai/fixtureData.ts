import sampleData from "../../../scripts/sample.json";

export const FIXTURE_TRANSCRIPTS = new Map(
	sampleData.scripts.map((script) => [
		script.title,
		script.turns.map((turn, index) => ({
			startMs: script.timing_ms[index],
			endMs: script.end_timing_ms[index],
			text: turn.text,
		})),
	]),
);

export const FIXTURE_SUMMARIES: ReadonlyMap<
	string,
	{
		desireText: string;
		decisionText: string;
		decisionReasonText: string;
		nextActionText: string;
	}
> = new Map([
	[
		"開始時期・勤怠データ移行・価格相談",
		{
			desireText:
				"切替月に勤怠の打刻漏れ・二重入力を避け、給与計算データを一つにしたい。",
			decisionText:
				"今月は現行運用を締め、翌月に並行確認し、その次の月を本運用の候補とします。値引きは行いません。",
			decisionReasonText:
				"テスト取込と管理者の確認が要るため、次の給与締めの後が安全。値引きは、提供する内容を変えずに売上だけを下げるため。",
			nextActionText:
				"個人情報を仮値にしたCSV例を受領し、項目・履歴移行可否と追加整形見積の要否を確認する。",
		},
	],
	[
		"領収書紛失とメール請求書の保存",
		{
			desireText:
				"領収書をなくした場合の精算可否、メール添付PDFの扱いを知りたい。",
			decisionText:
				"紛失理由・明細と代替資料を出し、上長・経理が証拠を確認。電子請求書はデータのまま保存し、メール本文に取引情報があればメールも残す。",
			decisionReasonText:
				"水野里奈さんは、履歴が取引内容を確かめる材料になるかを見て、経理が証拠として十分か判断すると述べています。また、国税庁の資料に電子データの保存について説明があると述べています。",
			nextActionText:
				"PDFと該当メールを保存領域へ入れ、台帳検索情報とインボイス記載事項を経理が点検する。",
		},
	],
	[
		"新人同士の経費締切の誤案内",
		{
			desireText: "経費申請の締切を確認したい。",
			decisionText:
				"規程の翌月第3営業日が正しい。小野寺の翌月5日という説明は経験1年の未確認発言で、規程と不一致。",
			decisionReasonText:
				"小野寺透さんは、以前の案内が今も有効か確認しておらず、版を見ずに答えたと述べています。村瀬彩さんは、古い手順書を見ていたら困るため版を照合すると述べています。",
			nextActionText:
				"村瀬は規程に従い、期限超過なら理由を添えて上長・経理主任へ確認する。",
		},
	],
]);

export const FIXTURE_MASK_PERSON_NAMES: readonly string[] = ["顧客担当A"];

export const FIXTURE_ANSWERS: ReadonlyMap<
	string,
	{ answerText: string; citedEvidenceIds: readonly string[] }
> = new Map([
	[
		"顧客が最も重視することは？",
		{
			answerText:
				"顧客担当Aは、切替月に打刻漏れや二重入力を起こさず、給与計算に使う勤怠を一つにすることを最も重視しています。",
			citedEvidenceIds: ["qa-1"],
		},
	],
	[
		"移行テストで何を照合する？",
		{
			answerText:
				"相沢直人さんは、直近の締め済み一か月分の件数と合計時間を照合する案を述べています。",
			citedEvidenceIds: ["qa-2"],
		},
	],
	[
		"本運用開始をいつ確約した？",
		{
			answerText:
				"相沢直人さんは、本運用の開始日を確約していません。翌月を並行確認の月とし、問題がなければその次の月を候補として、設定確認後に日付を確定する案です。",
			citedEvidenceIds: ["qa-3"],
		},
	],
	[
		"値引きを断った本当の理由は？",
		{
			answerText:
				"相沢直人さんは、今回は30人で複数年契約や対象人数の拡大も条件になく、提供範囲を変えずに売上だけを下げることになるため、値引きしないと述べています。",
			citedEvidenceIds: ["qa-4"],
		},
	],
	[
		"初期設定料はいくら？",
		{
			answerText:
				"料金ページでは、初期設定料は1契約30,000円（税別）とされています。",
			citedEvidenceIds: ["qa-5"],
		},
	],
	[
		"領収書をなくしたときの社内手続きは？",
		{
			answerText:
				"経費精算・値引き承認規程では、利用日・内容・金額・支払先・紛失理由を申請に記し、代替資料を添付すると定められています。代替資料がない場合は直属上長と経理主任が事実を確認し、経理主任が精算の可否を判断します。",
			citedEvidenceIds: ["qa-6"],
		},
	],
	[
		"メールで受け取った請求書PDFは紙だけでよい？",
		{
			answerText:
				"いいえ。水野里奈さんは、電子取引で受け取った請求書は原則としてデータのまま保存し、印刷しても元データを消さないよう説明しています。",
			citedEvidenceIds: ["qa-7", "qa-16"],
		},
	],
	[
		"メール本文も保存が必要な場合は？",
		{
			answerText:
				"水野里奈さんは、メール本文に取引条件や金額などの取引情報が書かれている場合は、メールも保存対象だと説明しています。",
			citedEvidenceIds: ["qa-8"],
		},
	],
	[
		"仕入税額控除には何を保存するのが原則？",
		{
			answerText:
				"水野里奈さんは、仕入税額控除には法定事項が記載された帳簿と請求書等の保存が必要だと説明しています。例外もあるため、請求書を見て経理で判断すると述べています。",
			citedEvidenceIds: ["qa-9"],
		},
	],
	[
		"翌月5日までの申請でよい？",
		{
			answerText:
				"いいえ。経費精算・値引き承認規程では、利用月の翌月第3営業日までと定められています。翌月5日までという説明は経験1年の小野寺透さんの発言で、規程と合いません。",
			citedEvidenceIds: ["qa-15"],
		},
	],
	[
		"小野寺は申請締切について何と案内した？",
		{
			answerText:
				"小野寺透さんは、翌月5日までで大丈夫だと案内し、前のチームでそう聞いた気がすると述べています。",
			citedEvidenceIds: ["qa-10"],
		},
	],
	[
		"CSVの休暇残数も取り込める？",
		{
			answerText:
				"相沢直人さんの発言からは、CSVの休暇残数を取り込めるかは分かりません。CSVにあるか確認してから移行範囲を決めると述べています。",
			citedEvidenceIds: ["qa-12"],
		},
	],
	[
		"全期間の過去データを必ず移行できる？",
		{
			answerText:
				"相沢直人さんは、過去全期間のデータを必ず移行できるとは約束していません。形式と項目を確認してから範囲を決めると述べています。",
			citedEvidenceIds: ["qa-13"],
		},
	],
	[
		"並行確認月に実際の給与計算をサンプル勤怠クラウドだけで行う？",
		{
			answerText:
				"相沢直人さんの発言からは、並行確認月の給与計算をサンプル勤怠クラウドだけで行うかは分かりません。現行の締めを止めずに差分を確認すると述べています。",
			citedEvidenceIds: ["qa-14"],
		},
	],
	[
		"経費締切を過ぎた申請は誰の確認を受ける？",
		{
			answerText:
				"経費精算・値引き承認規程では、期限後の申請は理由を添えて直属上長と経理主任の確認を受けると定められています。",
			citedEvidenceIds: ["qa-15"],
		},
	],
]);

export const FIXTURE_EVIDENCE_TEXTS: ReadonlyMap<string, string> = new Map([
	[
		"qa-1",
		"お願いします。社員は30人です。いちばん大事なのは、切替の月に打刻漏れや二重入力が起きず、給与計算に使う勤怠を一つにできることです。",
	],
	[
		"qa-2",
		"いまの画面だと、サンプル勤怠クラウドは社員番号、日付、出退勤時刻、休憩をCSVで取り込めます。まず直近の締め済み一か月分を複製環境で試し、件数と合計時間を照合する案です。",
	],
	[
		"qa-3",
		"それなら翌月を並行確認の月にし、現行の締めを止めずに差分を確認、問題がなければその次の月からサンプル勤怠クラウドを本運用にする案です。日付は設定確認後に確定します。",
	],
	[
		"qa-4",
		"標準価格は画面の料金表どおりです。今回は30人で、複数年契約や対象人数の拡大も条件にありません。値引きすると提供範囲を変えずに売上だけ下げることになるので、値引きはしません。必要機能を絞って月額を抑えるプラン比較ならできます。",
	],
	[
		"qa-5",
		"初期設定料は1契約30,000円（税別）。標準のCSV取込テスト1回と項目照合を含みます。",
	],
	[
		"qa-6",
		"利用日・内容・金額・支払先・紛失理由を申請に記し、代替資料を添付する。代替資料がない場合は直属上長と経理主任が事実確認し、経理主任が精算可否を判断する。",
	],
	[
		"qa-7",
		"電子取引で受け取った請求書データは、原則としてデータのまま保存します。印刷物も整理用に保管できますが、元データを消して紙だけにするのは避けてください。国税庁の電子帳簿保存法一問一答の問30と問31に説明があります。",
	],
	[
		"qa-8",
		"本文に取引条件や金額など取引情報が書かれている場合はメールも保存対象です。添付に請求書の情報があるだけなら添付ファイルを保存する扱いと、国税庁の問答にあります。今回は本文も見て分けましょう。",
	],
	[
		"qa-9",
		"仕入税額控除を受ける場合は、法定事項が記載された帳簿と請求書等の保存が要件です。適格請求書か、登録番号や税率別の金額など必要事項があるかを確認します。例外もあるので、請求書を見て経理で判断します。",
	],
	["qa-10", "たしか翌月5日までで大丈夫だよ。前のチームでそう聞いた気がする。"],
	[
		"qa-11",
		"うん、利用した月の次の月に申請するよ。締めてから領収書をまとめるから、翌月に出す形。",
	],
	[
		"qa-12",
		"勤怠の明細形式が合う範囲なら取り込み候補です。ただ、休暇残数や修正履歴は別項目なので、CSVにあるか確認してから範囲を決めましょう。過去全期間を入れられるとは、今は約束しません。",
	],
	[
		"qa-13",
		"勤怠の明細形式が合う範囲なら取り込み候補です。ただ、休暇残数や修正履歴は別項目なので、CSVにあるか確認してから範囲を決めましょう。過去全期間を入れられるとは、今は約束しません。",
	],
	[
		"qa-14",
		"それなら翌月を並行確認の月にし、現行の締めを止めずに差分を確認、問題がなければその次の月からサンプル勤怠クラウドを本運用にする案です。日付は設定確認後に確定します。",
	],
	[
		"qa-16",
		"メール本文または添付ファイルに取引情報がある場合、該当する電子データを所定の電子取引保存領域へ保存し、受領日・取引先・金額で検索可能にする。紙に印刷しても電子データは削除しない。",
	],
	[
		"qa-15",
		"立替経費は、利用月の翌月第3営業日までに申請する。期限後は理由を添え、直属上長と経理主任の確認を受ける。",
	],
]);

const questionEvidencePairs = [...FIXTURE_ANSWERS.entries()].flatMap(
	([question, answer]) =>
		answer.citedEvidenceIds.flatMap((id) => {
			const evidence = FIXTURE_EVIDENCE_TEXTS.get(id);
			return evidence ? [{ question, evidence }] : [];
		}),
);
questionEvidencePairs.push({
	question: "翌月5日までの申請でよい？",
	evidence: FIXTURE_EVIDENCE_TEXTS.get("qa-10") ?? "",
});
const characterPairs = (value: string): Set<string> => {
	const pairs = new Set<string>();
	for (let index = 0; index < value.length - 1; index += 1)
		pairs.add(value.slice(index, index + 2));
	for (const character of value) pairs.add(character);
	return pairs;
};
export const FIXTURE_EMBEDDING_KEYWORDS: readonly string[] = [
	...new Set(
		questionEvidencePairs.flatMap(({ question, evidence }) => {
			const evidencePairs = characterPairs(evidence);
			return [...characterPairs(question)].filter((pair) =>
				evidencePairs.has(pair),
			);
		}),
	),
];

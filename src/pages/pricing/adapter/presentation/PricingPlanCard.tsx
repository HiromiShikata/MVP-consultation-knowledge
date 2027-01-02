import { LabelValueList, SectionCard } from "../../../../components/ui";
import type { PricingPlan } from "../../domain/PricingPlan";
import "./pricing.css";

export type PricingPlanCardProps = {
	productName: string;
	plan: PricingPlan;
};

const planFeatures = ["SSO、", "二要素認証、", "監査ログ、", "ロールと権限"];

const planDescription =
	"相談の会話を画面と音声で記録し、確認済みの記録と資料を根拠に質問へ答えます。回答の根拠は、元の記録の該当箇所を開いて確かめられます。";

const formatYen = (amount: number) => `${amount.toLocaleString("ja-JP")}円`;

const formatHours = (minutes: number) =>
	`${(minutes / 60).toLocaleString("ja-JP")} 時間/月`;

export default function PricingPlanCard({
	productName,
	plan,
}: PricingPlanCardProps) {
	return (
		<SectionCard title="料金">
			<p className="pricing-plan-description">{planDescription}</p>
			<div className="pricing-plan-amount">
				<p className="pricing-plan-name">{`${productName} 月額プラン`}</p>
				<p className="pricing-plan-price">
					<strong>{formatYen(plan.monthlyAmountIncludingTaxYen)}</strong>
					<span>（税込）</span>
				</p>
				<p className="pricing-plan-tax-excluded">
					税抜価格 {formatYen(plan.monthlyAmountExcludingTaxYen)}
				</p>
			</div>
			<LabelValueList
				items={[
					{
						label: "録音時間",
						value: formatHours(plan.monthlyRecordingMinutes),
					},
					{
						label: "質問回数",
						value: `${plan.monthlyQuestionCount.toLocaleString("ja-JP")} 回/月`,
					},
					{ label: "ユーザー数", value: "上限なし" },
					{
						label: "機能",
						value: planFeatures.map((feature) => (
							<span key={feature} className="pricing-plan-feature">
								{feature}
							</span>
						)),
					},
				]}
			/>
			<a
				className="ui-button ui-button-primary pricing-plan-apply"
				href="/sign-up"
			>
				申込む
			</a>
			<nav className="pricing-plan-legal" aria-label="規約">
				<a href="/terms">利用規約</a>
				<a href="/privacy">プライバシーポリシー</a>
				<a href="/legal/commercial-transactions">特定商取引法に基づく表示</a>
			</nav>
		</SectionCard>
	);
}

import PricingPlanCard from "./PricingPlanCard";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: PricingPlanCard,
};
export default meta;
export const Default = {
	args: {
		productName: "相談ナレッジ",
		plan: {
			id: "monthly",
			monthlyAmountIncludingTaxYen: 1100,
			monthlyAmountExcludingTaxYen: 1000,
			monthlyRecordingMinutes: 1800,
			monthlyQuestionCount: 100,
		},
	},
};

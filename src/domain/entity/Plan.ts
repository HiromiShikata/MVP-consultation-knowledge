export type Plan = {
	id: string;
	monthlyAmountExcludingTaxYen: number;
	monthlyAmountIncludingTaxYen: number;
	includedRecordingMinutes: number;
	billingPeriod: "monthly";
	stripePriceId: string;
	stripeTaxRateId?: string;
};

export const planMonthlyTaxAmountYen = (plan: Plan) =>
	plan.monthlyAmountIncludingTaxYen - plan.monthlyAmountExcludingTaxYen;

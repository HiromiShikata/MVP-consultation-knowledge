export type PricingPlan = {
	id: string;
	monthlyAmountIncludingTaxYen: number;
	monthlyAmountExcludingTaxYen: number;
	monthlyRecordingMinutes: number;
	monthlyQuestionCount: number;
};

export type PricingPlanResponse = { plan: PricingPlan };

export type PricingPlanReadState =
	| { status: "loading" }
	| { status: "ready"; plan: PricingPlan }
	| { status: "notOpen" }
	| { status: "forbidden" }
	| { status: "error"; httpStatus: number | null };

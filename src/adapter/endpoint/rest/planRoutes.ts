import { Hono } from "hono";
import type { PaidPlan } from "../../config/paidSignUpConfig";

export type PlanRouteDeps = {
	plans: PaidPlan[];
};

export function createPlanRoutes(deps: PlanRouteDeps) {
	const routes = new Hono();

	routes.get("/plan", (context) => {
		const plan = deps.plans[0];
		if (!plan) throw new Error("paidPlanNotConfigured");
		return context.json({
			plan: {
				id: plan.id,
				monthlyAmountIncludingTaxYen: plan.monthlyAmountIncludingTaxYen,
				monthlyAmountExcludingTaxYen: plan.monthlyAmountExcludingTaxYen,
				monthlyRecordingMinutes: plan.monthlyRecordingMinutes,
				monthlyQuestionCount: plan.monthlyQuestionCount,
			},
		});
	});

	return routes;
}

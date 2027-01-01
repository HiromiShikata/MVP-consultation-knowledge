import { Hono, type Context } from "hono";
import {
	type OrganizationViewScope,
	viewScopeForPermission,
} from "../../../domain/consultation/consultationVisibility";
import type { QuestionDetailView } from "../../../domain/usecase/questionDetail";
import { questionAsk } from "../../../domain/usecase/questionAsk";
import {
	questionGet,
	questionList,
} from "../../../domain/usecase/questionQuery";
import type {
	QuestionCaller,
	QuestionPorts,
} from "../../../domain/usecase/questionPorts";
import type { ConsultationAi } from "../../../domain/usecase/consultationPorts";
import {
	isQuestionId,
	parseQuestionText,
} from "../../../domain/question/questionRules";
import { createAuth, errorResponse, readJson } from "./auth";
import type { TenantMonthlyUsageGate } from "../../../domain/usecase/tenantMonthlyUsageLimit";
import type { KnowledgeDeps } from "./restTypes";

export type QuestionRouteDeps = {
	ai: ConsultationAi;
	newId: () => string;
	questionRepositories: Pick<QuestionPorts, "questions" | "evidence">;
	tenantUsage?: TenantMonthlyUsageGate;
};

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 100;

const askResponseOf = (detail: QuestionDetailView) => ({
	id: detail.id,
	text: detail.text,
	status: detail.status,
	...(detail.conflicts ? { conflicts: detail.conflicts } : {}),
	answer: detail.answer
		? { text: detail.answer.text, citations: detail.citations }
		: null,
	askedAt: detail.askedAt,
});

function parsePageParameter(
	raw: string | undefined,
	fallback: number,
	max: number,
): number | null {
	if (raw === undefined) return fallback;
	if (!/^\d+$/.test(raw)) return null;
	const value = Number(raw);
	return value <= max ? value : null;
}

export function createQuestionRoutes(deps: KnowledgeDeps & QuestionRouteDeps) {
	const routes = new Hono();
	const auth = createAuth(deps);
	const questionPorts: QuestionPorts = {
		ai: deps.ai,
		clock: deps.clock,
		newId: deps.newId,
		tenantUsage: deps.tenantUsage,
		...deps.questionRepositories,
	};

	const askingCaller = async (
		context: Context,
	): Promise<{ caller: QuestionCaller } | { denial: Response }> => {
		const current = await auth.requireAuth(context);
		if (!current)
			return { denial: errorResponse(context, "invalidCredentials", 401) };
		if (!(await auth.permitted(current, "askQuestion")))
			return { denial: errorResponse(context, "forbidden") };
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		const grantedRoleIds = grants.map((grant) => grant.roleId);
		const askScope = viewScopeForPermission({
			permission: "askQuestion",
			roles,
			grantedRoleIds,
			organizations,
			ownOrganizationId: current.user.organizationId,
		});
		const ownConsultationsOnly = roles.some(
			(role) =>
				grantedRoleIds.includes(role.id) &&
				role.viewScope.kind === "ownConsultations" &&
				role.permissions.includes("askQuestion"),
		);
		const ownOrganizationId = current.user.organizationId;
		const documentScope: OrganizationViewScope =
			ownConsultationsOnly &&
			askScope.kind === "organizations" &&
			ownOrganizationId !== null
				? {
						kind: "organizations",
						organizationIds: [...askScope.organizationIds, ownOrganizationId],
					}
				: askScope;
		return {
			caller: {
				tenantId: current.tenant.id,
				minimumExperienceYears: current.tenant.minimumExperienceYears ?? 3,
				userId: current.user.id,
				askScope,
				documentScope,
				canViewScreenCaptures:
					(await auth.permitted(current, "recordConsultation")) ||
					(await auth.permitted(current, "reviewConsultation")),
				organizations,
			},
		};
	};

	routes.put("/questions/:questionId", async (context) => {
		const result = await askingCaller(context);
		if ("denial" in result) return result.denial;
		const questionId = context.req.param("questionId");
		if (!isQuestionId(questionId))
			return errorResponse(context, "invalidQuestionId", 422);
		const body = await readJson(context);
		const text = parseQuestionText(body.text);
		if (text === null)
			return errorResponse(context, "invalidQuestionText", 422);
		const outcome = await questionAsk(questionPorts, result.caller, {
			questionId,
			text,
		});
		switch (outcome.status) {
			case "created":
				return context.json(askResponseOf(outcome.detail), 201);
			case "existing":
				return context.json(askResponseOf(outcome.detail), 200);
			case "conflict":
				return errorResponse(context, "questionConflict", 409);
			case "notFound":
				return errorResponse(context, "notFound", 404);
			case "aiUnavailable":
				return errorResponse(context, "aiUnavailable", 503);
			case "aiDailyLimit":
				return errorResponse(context, "aiDailyLimit", 503);
			case "monthlyUsageLimitReached":
				return context.json(
					{
						error: {
							code: "monthlyUsageLimitReached",
							limitKind: outcome.limitKind,
							resetAtIso: outcome.resetAtIso,
						},
					},
					403,
				);
		}
	});

	routes.get("/questions", async (context) => {
		const result = await askingCaller(context);
		if ("denial" in result) return result.denial;
		const limit = parsePageParameter(
			context.req.query("limit"),
			DEFAULT_PAGE_LIMIT,
			MAX_PAGE_LIMIT,
		);
		const offset = parsePageParameter(
			context.req.query("offset"),
			0,
			Number.MAX_SAFE_INTEGER,
		);
		if (limit === null || offset === null || limit < 1)
			return errorResponse(context, "invalidPaging", 422);
		const page = await questionList(questionPorts, result.caller, {
			limit,
			offset,
		});
		return context.json({
			items: page.items,
			total: page.total,
			limit,
			offset,
		});
	});

	routes.get("/questions/:questionId", async (context) => {
		const result = await askingCaller(context);
		if ("denial" in result) return result.denial;
		const detail = await questionGet(
			questionPorts,
			result.caller,
			context.req.param("questionId"),
		);
		if (detail === null) return errorResponse(context, "notFound", 404);
		return context.json(detail);
	});

	return routes;
}

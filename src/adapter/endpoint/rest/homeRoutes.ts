import { Hono } from "hono";
import { createAuth, errorResponse } from "./auth";
import type { KnowledgeDeps } from "./restTypes";
import type { ConsultationRouteDeps } from "./consultationRoutes";
import {
	hasPermission,
	loadConsultationViewer,
	scopeOfPermission,
} from "./consultationViewer";
import { ConsultationHome } from "../../../domain/usecase/consultationHome";

export function createHomeRoutes(deps: KnowledgeDeps & ConsultationRouteDeps) {
	const routes = new Hono();
	const auth = createAuth(deps);

	routes.get("/health", (context) =>
		context.json({ aiMode: deps.ai.mode, models: deps.ai.modelIds }),
	);

	routes.get("/home", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const viewer = await loadConsultationViewer(deps, {
			user: current.user,
			tenantId: current.tenant.id,
		});
		const canRecord = hasPermission(viewer, "recordConsultation");
		const canReview = hasPermission(viewer, "reviewConsultation");
		const canAsk = hasPermission(viewer, "askQuestion");
		if (!canRecord && !canReview && !canAsk)
			return errorResponse(context, "forbidden", 403);
		const rows = await deps.consultation.consultations.listRowsByTenant(
			current.tenant.id,
		);
		return context.json(
			ConsultationHome({
				rows,
				viewer: { userId: current.user.id },
				recordScope: canRecord
					? scopeOfPermission(viewer, "recordConsultation")
					: null,
				reviewScope: canReview
					? scopeOfPermission(viewer, "reviewConsultation")
					: null,
				askQuestion: canAsk,
				recentQuestions: canAsk
					? await deps.consultation.questions.listRecentByUser(
							current.tenant.id,
							current.user.id,
							3,
						)
					: [],
				nowIso: deps.clock.nowIso(),
			}),
		);
	});

	return routes;
}

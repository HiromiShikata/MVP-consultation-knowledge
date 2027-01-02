import { Hono } from "hono";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { TermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/TermsDocumentVersionRepository";
import { TermsCurrentVersionsFind } from "../../../domain/usecase/TermsCurrentVersionsFind";
import { errorResponse } from "./auth";

export type TermsDocumentRouteDeps = {
	clock: Clock;
	termsDocumentVersions: TermsDocumentVersionRepository;
};

export function createTermsDocumentRoutes(deps: TermsDocumentRouteDeps) {
	const routes = new Hono();

	routes.get("/terms/current", async (context) => {
		const versions = await TermsCurrentVersionsFind(
			deps.termsDocumentVersions,
			deps.clock.nowIso(),
		);
		if (!versions) return errorResponse(context, "notFound", 404);
		return context.json({
			versions: versions.map((version) => ({
				id: version.id,
				kind: version.kind,
				markdownBody: version.markdownBody,
				effectiveFromIso: version.effectiveFromIso,
			})),
		});
	});

	return routes;
}

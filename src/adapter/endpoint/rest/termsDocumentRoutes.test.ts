import { describe, expect, it } from "vitest";
import type { TermsDocumentVersion } from "../../../domain/entity/TermsDocumentVersion";
import type { TermsDocumentKind } from "../../../domain/entity/TermsDocument";
import type { TermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/TermsDocumentVersionRepository";
import { createTermsDocumentRoutes } from "./termsDocumentRoutes";

const KINDS: TermsDocumentKind[] = [
	"termsOfService",
	"privacyPolicy",
	"specifiedCommercialTransactions",
];

const version = (kind: TermsDocumentKind): TermsDocumentVersion => ({
	id: `terms-${kind}-2027-01-01`,
	kind,
	markdownBody: `${kind} body`,
	effectiveFromIso: "2027-01-01T00:00:00.000Z",
});

const repositoryOf = (
	versions: TermsDocumentVersion[],
): TermsDocumentVersionRepository => ({
	findCurrent: async (kind) =>
		versions.find((item) => item.kind === kind) ?? null,
	save: async () => {},
});

const routesWith = (versions: TermsDocumentVersion[]) =>
	createTermsDocumentRoutes({
		clock: { nowIso: () => "2027-01-02T00:00:00.000Z" },
		termsDocumentVersions: repositoryOf(versions),
	});

describe("GET /terms/current", () => {
	it("answers the three current documents without a signed-in session", async () => {
		const routes = routesWith(KINDS.map(version));
		const response = await routes.request("/terms/current");
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			versions: { kind: string; markdownBody: string; id: string }[];
		};
		expect(body.versions.map((item) => item.kind).sort()).toEqual(
			[...KINDS].sort(),
		);
		expect(body.versions.every((item) => item.markdownBody.length > 0)).toBe(
			true,
		);
	});

	it.each([
		{ name: "no version is stored", versions: [] as TermsDocumentVersion[] },
		{
			name: "one kind is missing",
			versions: KINDS.slice(1).map(version),
		},
	])("answers not found when $name", async ({ versions }) => {
		const response = await routesWith(versions).request("/terms/current");
		expect(response.status).toBe(404);
	});
});

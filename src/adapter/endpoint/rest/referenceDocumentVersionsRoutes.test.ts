import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
	InMemoryInvitationRepository,
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { InMemoryTenantAuditLogRepository } from "../../../domain/usecase/testDoubles";
import { InMemoryReferenceDocumentRepository } from "../../../domain/usecase/referenceDocumentTestDoubles";
import { FixtureConsultationAi } from "../../ai/FixtureConsultationAi";
import { createAuthRoutes } from "./authRoutes";
import { createReferenceDocumentRoutes } from "./referenceDocumentRoutes";
import type { KnowledgeDeps } from "./restTypes";
import {
	ownerRole,
	ownerUser,
	password,
	root,
	superAdminRole,
	tenant,
} from "./testApp";

async function authenticatedApp() {
	const deps: KnowledgeDeps = {
		users: new InMemoryUserRepository([ownerUser]),
		sessions: new InMemorySessionRepository(),
		invitations: new InMemoryInvitationRepository([]),
		organizations: new InMemoryOrganizationRepository([root]),
		roles: new InMemoryRoleRepository([ownerRole, superAdminRole]),
		grants: new InMemoryUserRoleGrantRepository([
			{ userId: ownerUser.id, roleId: ownerRole.id },
		]),
		tenants: new InMemoryTenantRepository([tenant]),
		auditLogs: new InMemoryTenantAuditLogRepository(),
		referenceDocuments: new InMemoryReferenceDocumentRepository(),
		ai: new FixtureConsultationAi(),
		clock: { nowIso: () => "2026-12-28T00:00:00.000Z" },
		newSessionToken: () => "session",
		newInvitationToken: () => "invitation",
		hashToken: async (value) => `hash:${value}`,
		hashPassword: async (value) => `password:${value}`,
		loginRateLimits: { disabledForLocalDevelopment: true },
		verifyPassword: async (value, hashed) => hashed === `password:${value}`,
	};
	const app = new Hono();
	app.route("/api", createAuthRoutes(deps));
	app.route("/api", createReferenceDocumentRoutes(deps));
	const login = await app.request("/api/login", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"cf-connecting-ip": "203.0.113.10",
		},
		body: JSON.stringify({ email: ownerUser.email, password }),
	});
	const cookie = (login.headers.get("set-cookie") ?? "").match(
		/knowledge_session=[^;]+/,
	)?.[0];
	if (!cookie) throw new Error("login failed");
	return {
		app,
		repository: deps.referenceDocuments as InMemoryReferenceDocumentRepository,
		headers: { "content-type": "application/json", cookie },
	};
}

const documentBody = {
	name: "規程",
	kind: "internalPolicy",
	organizationId: root.id,
	sharedToChildOrganizations: false,
	contentType: "text/plain",
	text: "本文です。",
};

describe("reference document version creation", () => {
	it("accepts a current predecessor and rejects nonexistent, foreign, different-organization and superseded predecessors", async () => {
		const { app, headers, repository } = await authenticatedApp();
		const create = (name: string, previousReferenceDocumentId?: string) =>
			app.request("/api/reference-documents", {
				method: "POST",
				headers,
				body: JSON.stringify({
					...documentBody,
					name,
					version: "1",
					previousReferenceDocumentId,
				}),
			});
		const first = await create("First");
		expect(first.status).toBe(201);
		const { id: firstId } = (await first.json()) as { id: string };
		const firstDocument = repository.documents.find(
			(item) => item.id === firstId,
		);
		if (!firstDocument) throw new Error("missing first document");
		repository.documents.push({
			...firstDocument,
			id: "foreign",
			tenantId: "another-tenant",
		});
		repository.documents.push({
			...firstDocument,
			id: "different-org",
			organizationId: "another-organization",
		});
		const second = await create("Second", firstId);
		expect(second.status).toBe(201);
		for (const predecessor of [
			"missing",
			"foreign",
			"different-org",
			firstId,
		]) {
			const response = await create(`Invalid ${predecessor}`, predecessor);
			expect(response.status).toBe(400);
		}
	});
	it.each([true, false])(
		"rejects changing child sharing from %s in a new version",
		async (shared) => {
			const { app, headers } = await authenticatedApp();
			const first = await app.request("/api/reference-documents", {
				method: "POST",
				headers,
				body: JSON.stringify({
					...documentBody,
					name: "First",
					version: "1",
					sharedToChildOrganizations: shared,
				}),
			});
			expect(first.status).toBe(201);
			const { id } = (await first.json()) as { id: string };
			const next = await app.request("/api/reference-documents", {
				method: "POST",
				headers,
				body: JSON.stringify({
					...documentBody,
					name: "Next",
					version: "2",
					sharedToChildOrganizations: !shared,
					previousReferenceDocumentId: id,
				}),
			});
			expect(next.status).toBe(400);
		},
	);
});

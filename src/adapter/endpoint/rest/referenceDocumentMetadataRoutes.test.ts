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
	return { app, headers: { "content-type": "application/json", cookie } };
}

const documentBody = {
	name: "規程",
	kind: "internalPolicy",
	organizationId: root.id,
	sharedToChildOrganizations: false,
	contentType: "text/plain",
	text: "本文です。",
};

describe("reference document metadata routes", () => {
	it.each(["http://example.org/policy", "https://example.org/policy"])(
		"stores and returns metadata with %s",
		async (url) => {
			const { app, headers } = await authenticatedApp();
			const metadata = {
				version: "2",
				issuingDepartment: "総務",
				lastUpdatedAt: "2026-12-01",
				url,
			};
			const created = await app.request("/api/reference-documents", {
				method: "POST",
				headers,
				body: JSON.stringify({ ...documentBody, ...metadata }),
			});
			expect(created.status).toBe(201);
			const { id } = (await created.json()) as { id: string };
			const response = await app.request(`/api/reference-documents/${id}`, {
				headers,
			});
			expect(response.status).toBe(200);
			expect(await response.json()).toMatchObject({
				kind: "internalPolicy",
				...metadata,
			});
		},
	);
	it.each([
		"javascript:alert(1)",
		"data:text/html,hi",
		"ftp://example.org/a",
		"not-a-url",
	])("rejects unsafe URL %s", async (url) => {
		const { app, headers } = await authenticatedApp();
		const response = await app.request("/api/reference-documents", {
			method: "POST",
			headers,
			body: JSON.stringify({ ...documentBody, kind: "procedure", url }),
		});
		expect(response.status).toBe(400);
	});
	it("returns null for omitted optional metadata", async () => {
		const { app, headers } = await authenticatedApp();
		const response = await app.request("/api/reference-documents", {
			method: "POST",
			headers,
			body: JSON.stringify({ ...documentBody, kind: "other" }),
		});
		expect(response.status).toBe(201);
		const { id } = (await response.json()) as { id: string };
		const detail = await app.request(`/api/reference-documents/${id}`, {
			headers,
		});
		expect(await detail.json()).toMatchObject({
			version: null,
			issuingDepartment: null,
			lastUpdatedAt: null,
			url: null,
		});
	});
});

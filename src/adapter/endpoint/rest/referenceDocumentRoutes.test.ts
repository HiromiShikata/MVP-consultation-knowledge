import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Role } from "../../../domain/entity/Role";
import type { User } from "../../../domain/entity/User";
import type { UserRoleGrant } from "../../../domain/entity/UserRoleGrant";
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
	care,
	otherTenant,
	ownerRole,
	ownerUser,
	password,
	root,
	staffUser,
	superAdminRole,
	tenant,
} from "./testApp";

const documentManagerRole: Role = {
	id: "role-document-manager-care",
	tenantId: tenant.id,
	name: "資料の管理（業務支援部）",
	fixed: null,
	permissions: ["manageReferenceDocuments"],
	viewScope: {
		kind: "selectedOrganizations",
		organizationIds: [care.id],
		includeChildren: false,
	},
};

const readerRole: Role = {
	id: "role-reader",
	tenantId: tenant.id,
	name: "相談の記録",
	fixed: null,
	permissions: ["recordConsultation"],
	viewScope: { kind: "wholeTenant" },
};

const noPermissionRole: Role = {
	id: "role-none",
	tenantId: tenant.id,
	name: "権限なし",
	fixed: null,
	permissions: [],
	viewScope: { kind: "wholeTenant" },
};

const managerUser: User = {
	...staffUser,
	id: "user-manager",
	email: "manager@example.com",
};
const readerUser: User = {
	...staffUser,
	id: "user-reader",
	email: "reader@example.com",
};
const noneUser: User = {
	...staffUser,
	id: "user-none",
	email: "none@example.com",
};

const ownConsultationsRole: Role = {
	id: "role-own-consultations",
	tenantId: tenant.id,
	name: "自分の相談",
	fixed: null,
	permissions: ["recordConsultation"],
	viewScope: { kind: "ownConsultations" },
};

const ownConsultationsUser: User = {
	...staffUser,
	id: "user-own-consultations",
	email: "own-consultations@example.com",
	organizationId: care.id,
};

const users = [
	ownerUser,
	managerUser,
	readerUser,
	noneUser,
	ownConsultationsUser,
];
const grants: UserRoleGrant[] = [
	{ userId: ownerUser.id, roleId: ownerRole.id },
	{ userId: managerUser.id, roleId: documentManagerRole.id },
	{ userId: readerUser.id, roleId: readerRole.id },
	{ userId: noneUser.id, roleId: noPermissionRole.id },
	{ userId: ownConsultationsUser.id, roleId: ownConsultationsRole.id },
];

function makeMultiUserApp() {
	let sessionCount = 0;
	const dependencies: KnowledgeDeps = {
		users: new InMemoryUserRepository(users),
		sessions: new InMemorySessionRepository(),
		invitations: new InMemoryInvitationRepository([]),
		organizations: new InMemoryOrganizationRepository([root, care]),
		roles: new InMemoryRoleRepository([
			ownerRole,
			superAdminRole,
			documentManagerRole,
			readerRole,
			noPermissionRole,
			ownConsultationsRole,
		]),
		grants: new InMemoryUserRoleGrantRepository(grants),
		tenants: new InMemoryTenantRepository([tenant, otherTenant]),
		auditLogs: new InMemoryTenantAuditLogRepository(),
		referenceDocuments: new InMemoryReferenceDocumentRepository(),
		ai: new FixtureConsultationAi(),
		clock: { nowIso: () => "2026-12-28T00:00:00.000Z" },
		newSessionToken: () => `session-${++sessionCount}`,
		newInvitationToken: () => "invitation-token",
		hashToken: async (value: string) => `hash:${value}`,
		hashPassword: async (value: string) => `password:${value}`,
		loginRateLimits: { disabledForLocalDevelopment: true },
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `password:${value}`,
	};
	const app = new Hono();
	app.route("/api", createAuthRoutes(dependencies));
	app.route("/api", createReferenceDocumentRoutes(dependencies));
	return app;
}

type MultiUserApp = ReturnType<typeof makeMultiUserApp>;

async function cookieOf(app: MultiUserApp, email: string): Promise<string> {
	const response = await app.request("/api/login", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"cf-connecting-ip": "203.0.113.10",
		},
		body: JSON.stringify({ email, password }),
	});
	const setCookie = response.headers.get("set-cookie") ?? "";
	const match = setCookie.match(/knowledge_session=[^;]+/);
	if (match === null) throw new Error(`login failed for ${email}`);
	return match[0];
}

const jsonFor = (
	cookie: string,
	method: string,
	body?: unknown,
): RequestInit => ({
	method,
	headers: { "content-type": "application/json", cookie },
	body: body === undefined ? undefined : JSON.stringify(body),
});

const registerBody = (organizationId: string, text: string) => ({
	name: `資料 ${organizationId}`,
	kind: "procedure",
	organizationId,
	sharedToChildOrganizations: false,
	contentType: "text/plain",
	text,
});

describe("manageable organizations route", () => {
	it.each([
		{ email: ownerUser.email, status: 200, ids: [root.id, care.id] },
		{ email: managerUser.email, status: 200, ids: [care.id] },
		{ email: readerUser.email, status: 403, ids: undefined },
		{ email: noneUser.email, status: 403, ids: undefined },
	])(
		"$email gets $status with organizations $ids",
		async ({ email, status, ids }) => {
			const app = makeMultiUserApp();
			const cookie = await cookieOf(app, email);
			const response = await app.request(
				"/api/reference-documents/manageable-organizations",
				jsonFor(cookie, "GET"),
			);
			expect(response.status).toBe(status);
			if (ids === undefined) return;
			const body = (await response.json()) as {
				organizations: { id: string }[];
			};
			expect(body.organizations.map((row) => row.id)).toEqual(ids);
		},
	);
});

describe("reference document create route", () => {
	it.each([
		{
			name: "a manager registers into an organization they manage",
			email: managerUser.email,
			organizationId: care.id,
			status: 201,
		},
		{
			name: "a manager is refused for an organization they do not manage",
			email: managerUser.email,
			organizationId: root.id,
			status: 404,
		},
		{
			name: "a reader without the document permission is refused",
			email: readerUser.email,
			organizationId: care.id,
			status: 403,
		},
	])("$name", async ({ email, organizationId, status }) => {
		const app = makeMultiUserApp();
		const cookie = await cookieOf(app, email);
		const response = await app.request(
			"/api/reference-documents",
			jsonFor(cookie, "POST", registerBody(organizationId, "手順の本文です。")),
		);
		expect(response.status).toBe(status);
	});
});

describe("reference document list for a user whose role sees only their own consultations", () => {
	it("shows the documents of their organization and the ancestor documents shared down to it", async () => {
		const app = makeMultiUserApp();
		const ownerCookie = await cookieOf(app, ownerUser.email);
		const register = (name: string, organizationId: string, shared: boolean) =>
			app.request(
				"/api/reference-documents",
				jsonFor(ownerCookie, "POST", {
					...registerBody(organizationId, "手順の本文です。"),
					name,
					sharedToChildOrganizations: shared,
				}),
			);
		expect((await register("業務支援部の手順", care.id, false)).status).toBe(
			201,
		);
		expect((await register("本社の共有資料", root.id, true)).status).toBe(201);
		expect((await register("本社の非共有資料", root.id, false)).status).toBe(
			201,
		);

		const cookie = await cookieOf(app, ownConsultationsUser.email);
		const response = await app.request(
			"/api/reference-documents",
			jsonFor(cookie, "GET"),
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as { items: { name: string }[] };
		expect(body.items.map((item) => item.name).sort()).toEqual([
			"本社の共有資料",
			"業務支援部の手順",
		]);
	});
});

describe("reference document detail route", () => {
	const text = [
		"一つ目の段落です。",
		"二つ目の段落です。",
		"三つ目の段落です。",
	].join("\n\n");

	async function registerIn(app: MultiUserApp, organizationId: string) {
		const cookie = await cookieOf(app, ownerUser.email);
		const response = await app.request(
			"/api/reference-documents",
			jsonFor(cookie, "POST", registerBody(organizationId, text)),
		);
		expect(response.status).toBe(201);
		return ((await response.json()) as { id: string }).id;
	}

	it.each([
		{
			name: "a reader sees a root document",
			email: readerUser.email,
			organizationId: root.id,
			status: 200,
		},
		{
			name: "a manager of care does not see a root document",
			email: managerUser.email,
			organizationId: root.id,
			status: 404,
		},
		{
			name: "a manager of care sees a care document",
			email: managerUser.email,
			organizationId: care.id,
			status: 200,
		},
		{
			name: "a user without any read permission is refused",
			email: noneUser.email,
			organizationId: care.id,
			status: 403,
		},
	])("$name", async ({ email, organizationId, status }) => {
		const app = makeMultiUserApp();
		const id = await registerIn(app, organizationId);
		const cookie = await cookieOf(app, email);
		const response = await app.request(
			`/api/reference-documents/${id}`,
			jsonFor(cookie, "GET"),
		);
		expect(response.status).toBe(status);
	});

	it("returns the paragraph window requested by limit and offset", async () => {
		const app = makeMultiUserApp();
		const id = await registerIn(app, care.id);
		const cookie = await cookieOf(app, ownerUser.email);
		const response = await app.request(
			`/api/reference-documents/${id}?limit=2&offset=1`,
			jsonFor(cookie, "GET"),
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			passages: { items: { sequence: number; text: string }[]; total: number };
		};
		expect(body.passages.total).toBe(3);
		expect(body.passages.items).toEqual([
			{
				id: expect.any(String),
				sequence: 2,
				text: "二つ目の段落です。",
				heading: null,
			},
			{
				id: expect.any(String),
				sequence: 3,
				text: "三つ目の段落です。",
				heading: null,
			},
		]);
	});
});

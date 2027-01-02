import { describe, expect, it } from "vitest";
import type { Role } from "../../../domain/entity/Role";
import {
	care,
	makeApp,
	ownerRole,
	ownerUser,
	password,
	root,
	staffUser,
	superAdminRole,
	tenant,
} from "./testApp";

const careManagerRole: Role = {
	id: "role-care-manager",
	tenantId: tenant.id,
	name: "業務支援部の管理",
	fixed: null,
	permissions: ["manageUsersAndOrganizations"],
	viewScope: {
		kind: "selectedOrganizations",
		organizationIds: [care.id],
		includeChildren: true,
	},
};

const sessionCookie = "knowledge_session=session-token";

const appWithCareManager = () =>
	makeApp({
		roles: [ownerRole, superAdminRole, careManagerRole],
		grants: [{ userId: staffUser.id, roleId: careManagerRole.id }],
	});

const signedInAs = async (app: ReturnType<typeof makeApp>, email: string) => {
	const response = await app.request("/api/login", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"cf-connecting-ip": "203.0.113.10",
		},
		body: JSON.stringify({ email, password }),
	});
	expect(response.status).toBe(200);
	return sessionCookie;
};

const json = (method: string, cookie: string, body: unknown): RequestInit => ({
	method,
	headers: { "content-type": "application/json", cookie },
	body: JSON.stringify(body),
});

describe("organization change authorization", () => {
	it("refuses to rename an organization outside the actor's scope", async () => {
		const app = appWithCareManager();
		const cookie = await signedInAs(app, staffUser.email);
		const response = await app.request(
			`/api/organizations/${root.id}`,
			json("PUT", cookie, { name: "改名", parentId: null }),
		);
		expect(response.status).toBe(403);
	});

	it("refuses to move a managed organization out from an unmanaged parent", async () => {
		const app = appWithCareManager();
		const cookie = await signedInAs(app, staffUser.email);
		const response = await app.request(
			`/api/organizations/${care.id}`,
			json("PUT", cookie, { name: care.name, parentId: null }),
		);
		expect(response.status).toBe(403);
	});

	it("refuses to create a top-level organization without whole-tenant scope", async () => {
		const app = appWithCareManager();
		const cookie = await signedInAs(app, staffUser.email);
		const response = await app.request(
			"/api/organizations",
			json("POST", cookie, { name: "新設", parentId: null }),
		);
		expect(response.status).toBe(403);
	});

	it("creates a child organization under one the actor manages", async () => {
		const app = appWithCareManager();
		const cookie = await signedInAs(app, staffUser.email);
		const response = await app.request(
			"/api/organizations",
			json("POST", cookie, { name: "業務支援部の下", parentId: care.id }),
		);
		expect(response.status).toBe(201);
	});

	it("refuses a CSV import that moves an organization outside the actor's scope", async () => {
		const app = appWithCareManager();
		const cookie = await signedInAs(app, staffUser.email);
		const response = await app.request("/api/organizations/csv", {
			method: "POST",
			headers: { cookie },
			body: "組織名,親の組織名\n業務支援部,\n",
		});
		expect(await response.json()).toMatchObject({ ok: false });
		const list = await app.request("/api/organizations", {
			headers: { cookie },
		});
		const body = (await list.json()) as {
			organizations: { id: string; parentId: string | null }[];
		};
		expect(body.organizations.find((row) => row.id === care.id)?.parentId).toBe(
			root.id,
		);
	});

	it("lets the whole-tenant owner change any organization", async () => {
		const app = makeApp();
		const cookie = await signedInAs(app, ownerUser.email);
		const response = await app.request(
			`/api/organizations/${care.id}`,
			json("PUT", cookie, { name: care.name, parentId: null }),
		);
		expect(response.status).toBe(200);
	});
});

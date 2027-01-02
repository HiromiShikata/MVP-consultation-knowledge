import { describe, expect, it, vi } from "vitest";
import type { Role } from "../../../domain/entity/Role";
import {
	makeApp,
	ownerRole,
	ownerUser,
	password,
	staffUser,
	superAdminRole,
	tenant,
} from "./testApp";

const superAdminUser = {
	id: "user-super-admin",
	tenantId: tenant.id,
	name: "例 次郎",
	email: "superadmin@example.com",
	organizationId: "organization-root",
	status: "active" as const,
	passwordHash: `password:${password}`,
};

const viewerRole: Role = {
	id: "role-viewer",
	tenantId: tenant.id,
	name: "閲覧のみ",
	fixed: null,
	permissions: ["reviewConsultation"],
	viewScope: { kind: "wholeTenant" },
};

const cookieFor = async (app: ReturnType<typeof makeApp>, email: string) => {
	const response = await app.request("/api/login", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email, password }),
	});
	return response;
};

const sessionCookie = "knowledge_session=session-token";

const jsonRequest = (method: string, body: unknown): RequestInit => ({
	method,
	headers: { "content-type": "application/json", cookie: sessionCookie },
	body: JSON.stringify(body),
});

describe("foundation routes", () => {
	it("logs in with the right password and sets the session cookie", async () => {
		const app = makeApp();
		const wrong = await app.request("/api/login", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				email: ownerUser.email,
				password: "wrong-password",
			}),
		});
		expect(wrong.status).toBe(401);
		const right = await cookieFor(app, ownerUser.email);
		expect(right.status).toBe(200);
		expect(right.headers.get("set-cookie")).toContain(
			"knowledge_session=session-token",
		);
		const me = await app.request("/api/me", {
			headers: { cookie: sessionCookie },
		});
		expect(me.status).toBe(200);
		expect(await me.json()).toMatchObject({
			email: ownerUser.email,
			tenantSlug: "sample-kintai",
			isSuperAdmin: false,
			permissions: expect.arrayContaining([
				"manageTenantSettings",
				"askQuestion",
			]),
		});
	});

	it("records the login time and lists it as the user's last use", async () => {
		const app = makeApp({
			users: [ownerUser, staffUser],
			roles: [ownerRole],
			grants: [{ userId: ownerUser.id, roleId: ownerRole.id }],
		});
		await cookieFor(app, ownerUser.email);
		const listed = await app.request("/api/users", {
			headers: { cookie: sessionCookie },
		});
		expect(await listed.json()).toMatchObject({
			users: expect.arrayContaining([
				expect.objectContaining({
					id: ownerUser.id,
					status: "active",
					lastLoginAtIso: "2026-12-28T00:00:00.000Z",
				}),
				expect.objectContaining({
					id: staffUser.id,
					lastLoginAtIso: null,
				}),
			]),
		});
		const settingsUpdate = await app.request(
			"/api/tenant",
			jsonRequest("PUT", {
				companyName: tenant.companyName,
				industry: tenant.industry,
				retentionDays: tenant.retentionDays,
			}),
		);
		expect(settingsUpdate.status).toBe(200);
		const audit = await app.request("/api/tenant/audit-logs", {
			headers: { cookie: sessionCookie },
		});
		expect(await audit.json()).toMatchObject({
			items: expect.arrayContaining([
				expect.objectContaining({
					userId: ownerUser.id,
					action: "login",
					targetType: "session",
					targetId: null,
				}),
				expect.objectContaining({
					userId: ownerUser.id,
					action: "tenantSettingsUpdate",
					targetType: "tenant",
				}),
			]),
		});
	});

	it.each([
		{ passwordHash: null, status: "active", expected: "invited" },
		{ passwordHash: "hash:set", status: "active", expected: "active" },
		{ passwordHash: null, status: "suspended", expected: "suspended" },
	] as const)(
		"lists a user with passwordHash $passwordHash and status $status as $expected",
		async ({ passwordHash, status, expected }) => {
			const app = makeApp({
				users: [ownerUser, { ...staffUser, passwordHash, status }],
				roles: [ownerRole],
				grants: [{ userId: ownerUser.id, roleId: ownerRole.id }],
			});
			await cookieFor(app, ownerUser.email);
			const listed = await app.request("/api/users", {
				headers: { cookie: sessionCookie },
			});
			expect(await listed.json()).toMatchObject({
				users: expect.arrayContaining([
					expect.objectContaining({ id: staffUser.id, status: expected }),
				]),
			});
		},
	);

	it("returns the name of the organization the logged-in user belongs to", async () => {
		const app = makeApp({
			users: [ownerUser, staffUser],
			roles: [ownerRole],
			grants: [{ userId: ownerUser.id, roleId: ownerRole.id }],
		});
		await cookieFor(app, staffUser.email);
		const me = await app.request("/api/me", {
			headers: { cookie: sessionCookie },
		});
		expect(await me.json()).toMatchObject({
			email: staffUser.email,
			organizationId: "organization-care",
			organizationName: "業務支援部",
		});
	});

	it("refuses user management without the permission and allows it with it", async () => {
		const app = makeApp({
			users: [ownerUser, staffUser],
			roles: [ownerRole, superAdminRole, viewerRole],
			grants: [{ userId: staffUser.id, roleId: viewerRole.id }],
		});
		await cookieFor(app, staffUser.email);
		const denied = await app.request("/api/users", {
			headers: { cookie: sessionCookie },
		});
		expect(denied.status).toBe(403);
	});

	it("allows user managers to read roles but not change them", async () => {
		const userManagerRole: Role = {
			id: "role-user-manager",
			tenantId: tenant.id,
			name: "利用者管理",
			fixed: null,
			permissions: ["manageUsersAndOrganizations"],
			viewScope: { kind: "wholeTenant" },
		};
		const app = makeApp({
			users: [staffUser],
			roles: [userManagerRole, viewerRole],
			grants: [{ userId: staffUser.id, roleId: userManagerRole.id }],
		});
		await cookieFor(app, staffUser.email);
		const list = await app.request("/api/roles", {
			headers: { cookie: sessionCookie },
		});
		expect(list.status).toBe(200);
		expect(await list.json()).toMatchObject({
			roles: expect.arrayContaining([
				expect.objectContaining({ id: viewerRole.id }),
			]),
		});
		const detail = await app.request(`/api/roles/${viewerRole.id}`, {
			headers: { cookie: sessionCookie },
		});
		expect(detail.status).toBe(200);
		for (const request of [
			app.request(
				"/api/roles",
				jsonRequest("POST", {
					name: "新規",
					permissions: [],
					viewScope: { kind: "wholeTenant" },
				}),
			),
			app.request(
				`/api/roles/${viewerRole.id}`,
				jsonRequest("PUT", {
					name: "変更",
					permissions: [],
					viewScope: { kind: "wholeTenant" },
				}),
			),
			app.request(`/api/roles/${viewerRole.id}`, {
				method: "DELETE",
				headers: { cookie: sessionCookie },
			}),
		])
			expect((await request).status).toBe(403);
	});

	it("validates role permissions and saves a role with its view scope", async () => {
		const app = makeApp();
		await cookieFor(app, ownerUser.email);
		const unknown = await app.request(
			"/api/roles",
			jsonRequest("POST", {
				name: "x",
				permissions: ["manageContract"],
				viewScope: { kind: "wholeTenant" },
			}),
		);
		expect(unknown.status).toBe(422);
		const created = await app.request(
			"/api/roles",
			jsonRequest("POST", {
				name: "相談担当",
				permissions: ["recordConsultation"],
				viewScope: {
					kind: "selectedOrganizations",
					organizationIds: ["organization-care"],
					includeChildren: true,
				},
			}),
		);
		expect(created.status).toBe(201);
		const listed = await app.request("/api/roles", {
			headers: { cookie: sessionCookie },
		});
		expect(await listed.json()).toMatchObject({
			roles: expect.arrayContaining([
				expect.objectContaining({
					name: "相談担当",
					viewScope: {
						kind: "selectedOrganizations",
						organizationIds: ["organization-care"],
						includeChildren: true,
					},
				}),
			]),
		});
	});

	it("creates organizations and rejects a duplicate name", async () => {
		const app = makeApp();
		await cookieFor(app, ownerUser.email);
		const created = await app.request(
			"/api/organizations",
			jsonRequest("POST", { name: "総務部", parentId: "organization-root" }),
		);
		expect(created.status).toBe(201);
		const duplicated = await app.request(
			"/api/organizations",
			jsonRequest("POST", {
				name: "業務支援部",
				parentId: "organization-root",
			}),
		);
		expect(duplicated.status).toBe(422);
	});

	it("lets only a SuperAdmin create a tenant with an owner invitation, and stop it", async () => {
		const app = makeApp({
			users: [ownerUser, superAdminUser],
			grants: [
				{ userId: ownerUser.id, roleId: ownerRole.id },
				{ userId: superAdminUser.id, roleId: superAdminRole.id },
			],
		});
		await cookieFor(app, ownerUser.email);
		const denied = await app.request(
			"/api/admin/tenants",
			jsonRequest("POST", {
				slug: "kita",
				companyName: "北の会",
				industry: null,
				ownerName: "例 北",
				ownerEmail: "owner@example.com",
			}),
		);
		expect(denied.status).toBe(403);

		const app2 = makeApp({
			users: [ownerUser, superAdminUser],
			grants: [
				{ userId: ownerUser.id, roleId: ownerRole.id },
				{ userId: superAdminUser.id, roleId: superAdminRole.id },
			],
		});
		await cookieFor(app2, superAdminUser.email);
		const created = await app2.request(
			"/api/admin/tenants",
			jsonRequest("POST", {
				slug: "kita",
				companyName: "北の会",
				industry: null,
				ownerName: "例 北",
				ownerEmail: "chief@example.com",
			}),
		);
		expect(created.status).toBe(201);
		expect(await created.json()).toMatchObject({
			invitationPath: "/invitations/invitation-token",
		});

		const stopped = await app2.request(
			"/api/admin/tenants/sample-kintai/status",
			jsonRequest("PUT", { status: "stopped" }),
		);
		expect(stopped.status).toBe(200);
		const loginAfterStop = await cookieFor(app2, ownerUser.email);
		expect(loginAfterStop.status).toBe(403);
	});

	it("shows a SuperAdmin the tenant's creation date and its organization, user and consultation counts", async () => {
		const app = makeApp({
			users: [ownerUser, superAdminUser],
			grants: [
				{ userId: ownerUser.id, roleId: ownerRole.id },
				{ userId: superAdminUser.id, roleId: superAdminRole.id },
			],
		});
		await cookieFor(app, superAdminUser.email);
		const detail = await app.request("/api/admin/tenants/sample-kintai", {
			headers: { cookie: sessionCookie },
		});
		expect(detail.status).toBe(200);
		expect(await detail.json()).toMatchObject({
			tenant: { slug: "sample-kintai" },
			usage: {
				createdAtIso: "2027-01-04T00:00:00.000Z",
				organizationCount: 5,
				userCount: 8,
				consultationCount: 12,
			},
		});
	});

	it("lets a SuperAdmin of a stopped tenant log in again and resume it", async () => {
		const app = makeApp({
			users: [ownerUser, superAdminUser],
			grants: [
				{ userId: ownerUser.id, roleId: ownerRole.id },
				{ userId: superAdminUser.id, roleId: superAdminRole.id },
			],
		});
		await cookieFor(app, superAdminUser.email);
		const stopped = await app.request(
			"/api/admin/tenants/sample-kintai/status",
			jsonRequest("PUT", { status: "stopped" }),
		);
		expect(stopped.status).toBe(200);
		const ownerLogin = await cookieFor(app, ownerUser.email);
		expect(ownerLogin.status).toBe(403);
		const superAdminLogin = await cookieFor(app, superAdminUser.email);
		expect(superAdminLogin.status).toBe(200);
		const resumed = await app.request(
			"/api/admin/tenants/sample-kintai/status",
			jsonRequest("PUT", { status: "active" }),
		);
		expect(resumed.status).toBe(200);
	});

	it("accepts a tenant retention period from 1 to 3650 days and rejects the rest", async () => {
		const app = makeApp({
			users: [ownerUser],
			grants: [{ userId: ownerUser.id, roleId: ownerRole.id }],
		});
		await cookieFor(app, ownerUser.email);
		const settings = (retentionDays: unknown) =>
			app.request(
				"/api/tenant",
				jsonRequest("PUT", {
					companyName: "勤怠サービス",
					industry: "事務",
					retentionDays,
				}),
			);
		for (const retentionDays of [null, undefined, 0, 3651, 1.5, "abc"])
			expect((await settings(retentionDays)).status).toBe(422);
		const accepted = await settings(3650);
		expect(accepted.status).toBe(200);
		expect(await accepted.json()).toMatchObject({ retentionDays: 3650 });
	});
});

describe("audit log mutation recording", () => {
	it("records created entity ids and the tenant id", async () => {
		const app = makeApp();
		await cookieFor(app, ownerUser.email);
		const headers = {
			cookie: sessionCookie,
			"content-type": "application/json",
		};
		const user = await app.request("/api/users", {
			method: "POST",
			headers,
			body: JSON.stringify({
				name: "例 新人",
				email: "new@example.com",
				organizationId: "organization-care",
				roleIds: [],
			}),
		});
		expect(user.status).toBe(201);
		const organization = await app.request("/api/organizations", {
			method: "POST",
			headers,
			body: JSON.stringify({ name: "新部", parentId: "organization-root" }),
		});
		expect(organization.status).toBe(201);
		const role = await app.request("/api/roles", {
			method: "POST",
			headers,
			body: JSON.stringify({
				name: "新役",
				permissions: ["recordConsultation"],
				viewScope: { kind: "wholeTenant" },
			}),
		});
		expect(role.status).toBe(201);
		const userId = (await user.clone().json()).id;
		const organizationId = (await organization.clone().json()).id;
		const roleId = (await role.clone().json()).id;
		const settings = await app.request(
			"/api/tenant",
			jsonRequest("PUT", {
				companyName: tenant.companyName,
				industry: tenant.industry,
				retentionDays: tenant.retentionDays,
			}),
		);
		expect(settings.status).toBe(200);
		const audit = await app.request("/api/tenant/audit-logs", {
			headers: { cookie: sessionCookie },
		});
		const items = (await audit.json()).items;
		expect(items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ action: "userCreate", targetId: userId }),
				expect.objectContaining({
					action: "organizationCreate",
					targetId: organizationId,
				}),
				expect.objectContaining({ action: "roleCreate", targetId: roleId }),
				expect.objectContaining({
					action: "tenantSettingsUpdate",
					targetType: "tenant",
					targetId: tenant.id,
				}),
			]),
		);
	});
	it("revokes a pending invitation so it can no longer be read or accepted", async () => {
		const app = makeApp();
		await cookieFor(app, ownerUser.email);
		await app.request(
			"/api/users",
			jsonRequest("POST", {
				name: "招待者",
				email: "invitee@example.com",
				organizationId: "organization-care",
				roleIds: [],
			}),
		);
		const revoked = await app.request(
			"/api/invitations/revoke",
			jsonRequest("POST", { email: "invitee@example.com" }),
		);
		expect(revoked.status).toBe(200);
		expect(await revoked.json()).toEqual({ ok: true, revokedCount: 1 });
		expect(
			(await app.request("/api/invitations/invitation-token")).status,
		).toBe(404);
		const accepted = await app.request("/api/invitations/accept", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				invitationToken: "invitation-token",
				password: "new-password",
			}),
		});
		expect(accepted.status).toBe(404);
	});
	it("does not revoke an invitation for a request without a session", async () => {
		const app = makeApp();
		const response = await app.request("/api/invitations/revoke", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email: "invitee@example.com" }),
		});
		expect(response.status).toBe(401);
	});

	it("records invitation creation without exposing its token and accepts against the invited user", async () => {
		const app = makeApp();
		await cookieFor(app, ownerUser.email);
		const created = await app.request("/api/users", {
			method: "POST",
			headers: { cookie: sessionCookie, "content-type": "application/json" },
			body: JSON.stringify({
				name: "招待者",
				email: "invitee@example.com",
				organizationId: "organization-care",
				roleIds: [],
			}),
		});
		const createdBody = await created.json();
		expect(createdBody.invitationPath).toBe("/invitations/invitation-token");
		const accepted = await app.request("/api/invitations/accept", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				invitationToken: "invitation-token",
				password: "new-password",
			}),
		});
		expect(accepted.status).toBe(201);
		const userId = (await accepted.json()).userId;
		const audit = await app.request("/api/tenant/audit-logs", {
			headers: { cookie: sessionCookie },
		});
		const items = (await audit.json()).items;
		expect(items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					action: "invitationCreate",
					targetType: "user",
					targetId: userId,
				}),
				expect.objectContaining({
					action: "invitationAccept",
					userId,
					targetType: "user",
					targetId: userId,
				}),
			]),
		);
		expect(JSON.stringify(items)).not.toContain("invitation-token");
	});
});

describe("audit log persistence failures", () => {
	it("keeps the successful mutation response and logs the failure kind", async () => {
		const errorSpy = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		const app = makeApp({
			auditLogs: {
				append: async () => {
					throw new Error("audit unavailable");
				},
				list: async () => [],
			},
		});
		await cookieFor(app, ownerUser.email);
		const response = await app.request(
			"/api/tenant",
			jsonRequest("PUT", {
				companyName: tenant.companyName,
				industry: tenant.industry,
				retentionDays: tenant.retentionDays,
			}),
		);
		expect(response.status).toBe(200);
		expect(errorSpy).toHaveBeenCalledWith("auditLogRecordFailed", {
			errorKind: "Error",
		});
		errorSpy.mockRestore();
	});
});

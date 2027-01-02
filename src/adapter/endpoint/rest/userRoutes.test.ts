import { describe, expect, it } from "vitest";
import type { Role } from "../../../domain/entity/Role";
import type { User } from "../../../domain/entity/User";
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

const viewerRole: Role = {
	id: "role-viewer",
	tenantId: tenant.id,
	name: "閲覧のみ",
	fixed: null,
	permissions: ["reviewConsultation"],
	viewScope: { kind: "wholeTenant" },
};

const careManagerRole: Role = {
	id: "role-care-manager",
	tenantId: tenant.id,
	name: "業務支援部の管理",
	fixed: null,
	permissions: ["manageUsersAndOrganizations"],
	viewScope: {
		kind: "selectedOrganizations",
		organizationIds: [care.id],
		includeChildren: false,
	},
};

const colleagueUser: User = {
	id: "user-colleague",
	tenantId: tenant.id,
	name: "例 次郎",
	email: "colleague@example.com",
	organizationId: care.id,
	status: "active",
	passwordHash: null,
	lastLoginAtIso: null,
};

const csvHeader = "氏名,メール,所属の組織名,ロール名\n";
const sessionCookie = "knowledge_session=session-token";

const signedInAs = async (app: ReturnType<typeof makeApp>, email: string) => {
	const response = await app.request("/api/login", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email, password }),
	});
	expect(response.status).toBe(200);
	return sessionCookie;
};

const importCsv = (
	app: ReturnType<typeof makeApp>,
	cookie: string,
	csvText: string,
) =>
	app.request("/api/users/csv", {
		method: "POST",
		headers: { "content-type": "application/json", cookie },
		body: JSON.stringify({ csvText }),
	});

const strongRole: Role = {
	id: "role-strong",
	tenantId: tenant.id,
	name: "全体の確認と管理",
	fixed: null,
	permissions: ["reviewConsultation", "manageUsersAndOrganizations"],
	viewScope: { kind: "wholeTenant" },
};

const grantRoles = (
	app: ReturnType<typeof makeApp>,
	cookie: string,
	userId: string,
	roleIds: string[],
) =>
	app.request(`/api/users/${userId}/grants`, {
		method: "PUT",
		headers: { "content-type": "application/json", cookie },
		body: JSON.stringify({ roleIds }),
	});

describe("custom role delegation", () => {
	it.each([
		{ name: "the actor's own account", userId: staffUser.id },
		{ name: "a managed user in the actor's scope", userId: colleagueUser.id },
	])(
		"refuses granting a role with permissions the actor lacks to $name",
		async ({ userId }) => {
			const app = makeApp({
				users: [ownerUser, staffUser, colleagueUser],
				roles: [ownerRole, superAdminRole, careManagerRole, strongRole],
				grants: [{ userId: staffUser.id, roleId: careManagerRole.id }],
			});
			const cookie = await signedInAs(app, staffUser.email);
			const response = await grantRoles(app, cookie, userId, [strongRole.id]);
			expect(response.status).toBe(403);
		},
	);

	it("refuses an invitation that grants a role with permissions the actor lacks", async () => {
		const app = makeApp({
			users: [ownerUser, staffUser],
			roles: [ownerRole, superAdminRole, careManagerRole, strongRole],
			grants: [{ userId: staffUser.id, roleId: careManagerRole.id }],
		});
		const cookie = await signedInAs(app, staffUser.email);
		const response = await app.request("/api/users", {
			method: "POST",
			headers: { "content-type": "application/json", cookie },
			body: JSON.stringify({
				name: "例 四郎",
				email: "invitee@example.com",
				organizationId: care.id,
				roleIds: [strongRole.id],
			}),
		});
		expect(response.status).toBe(403);
	});

	it("refuses a CSV row granting a role with permissions the actor lacks", async () => {
		const app = makeApp({
			users: [ownerUser, staffUser],
			roles: [ownerRole, superAdminRole, careManagerRole, strongRole],
			grants: [{ userId: staffUser.id, roleId: careManagerRole.id }],
		});
		const cookie = await signedInAs(app, staffUser.email);
		const response = await importCsv(
			app,
			cookie,
			`${csvHeader}例 四郎,invitee@example.com,業務支援部,全体の確認と管理\n`,
		);
		expect(response.status).toBe(422);
	});

	it("grants a role whose permissions the actor holds within its scope", async () => {
		const app = makeApp({
			users: [ownerUser, staffUser, colleagueUser],
			roles: [ownerRole, superAdminRole, careManagerRole],
			grants: [{ userId: staffUser.id, roleId: careManagerRole.id }],
		});
		const cookie = await signedInAs(app, staffUser.email);
		const response = await grantRoles(app, cookie, colleagueUser.id, [
			careManagerRole.id,
		]);
		expect(response.status).toBe(200);
	});
});

describe("user CSV import authorization", () => {
	it("refuses a CSV row that grants SuperAdmin, even to a new user", async () => {
		const app = makeApp();
		const cookie = await signedInAs(app, ownerUser.email);
		const response = await importCsv(
			app,
			cookie,
			`${csvHeader}例 次郎,new@example.com,業務支援部,SuperAdmin\n`,
		);
		expect(response.status).toBe(422);
		const list = await app.request("/api/users", { headers: { cookie } });
		const body = (await list.json()) as { users: { email: string }[] };
		expect(body.users.map((user) => user.email)).not.toContain(
			"new@example.com",
		);
	});

	it("refuses a CSV row that grants SuperAdmin to an existing user", async () => {
		const app = makeApp();
		const cookie = await signedInAs(app, ownerUser.email);
		const response = await importCsv(
			app,
			cookie,
			`${csvHeader}例 花子,staff@example.com,業務支援部,SuperAdmin\n`,
		);
		expect(response.status).toBe(422);
		const staff = await app.request(`/api/users/${staffUser.id}`, {
			headers: { cookie },
		});
		expect(await staff.json()).toMatchObject({ roleIds: [] });
	});

	it("refuses a CSV row for a user in an organization outside the actor's scope", async () => {
		const app = makeApp({
			roles: [ownerRole, superAdminRole, viewerRole, careManagerRole],
			grants: [{ userId: staffUser.id, roleId: careManagerRole.id }],
		});
		const cookie = await signedInAs(app, staffUser.email);
		const response = await importCsv(
			app,
			cookie,
			`${csvHeader}例 太郎,owner@example.com,本社,閲覧のみ\n`,
		);
		expect(response.status).toBe(422);
		expect(await response.json()).toMatchObject({
			error: { code: "invalidCsv" },
		});
	});

	it("imports a row for a user inside the actor's scope", async () => {
		const app = makeApp({
			users: [ownerUser, staffUser, colleagueUser],
			roles: [ownerRole, superAdminRole, viewerRole, careManagerRole],
			grants: [{ userId: staffUser.id, roleId: careManagerRole.id }],
		});
		const cookie = await signedInAs(app, staffUser.email);
		const response = await importCsv(
			app,
			cookie,
			`${csvHeader}例 次郎,colleague@example.com,業務支援部,${careManagerRole.name}\n`,
		);
		expect(response.status).toBe(200);
		const colleague = await app.request(`/api/users/${colleagueUser.id}`, {
			headers: { cookie },
		});
		expect(await colleague.json()).toMatchObject({
			roleIds: [careManagerRole.id],
		});
	});
});

describe("user changes that reach a SuperAdmin", () => {
	const superAdminUser: User = {
		id: "user-super-admin",
		tenantId: tenant.id,
		name: "例 三郎",
		email: "superadmin@example.com",
		organizationId: root.id,
		status: "active",
		passwordHash: null,
		lastLoginAtIso: null,
	};

	it.each([
		{
			name: "replacing its grants",
			method: "PUT",
			path: `/api/users/${superAdminUser.id}/grants`,
			body: { roleIds: [viewerRole.id] },
		},
		{
			name: "suspending it",
			method: "PUT",
			path: `/api/users/${superAdminUser.id}/status`,
			body: { status: "suspended" },
		},
	])(
		"refuses $name by a non SuperAdmin owner",
		async ({ method, path, body }) => {
			const app = makeApp({
				users: [ownerUser, staffUser, superAdminUser],
				roles: [ownerRole, superAdminRole, viewerRole],
				grants: [
					{ userId: ownerUser.id, roleId: ownerRole.id },
					{ userId: superAdminUser.id, roleId: superAdminRole.id },
				],
			});
			const cookie = await signedInAs(app, ownerUser.email);
			const response = await app.request(path, {
				method,
				headers: { "content-type": "application/json", cookie },
				body: JSON.stringify(body),
			});
			expect(response.status).toBe(403);
		},
	);
});

describe("user invitations", () => {
	const inviteUser = (
		app: ReturnType<typeof makeApp>,
		cookie: string,
		roleIds: string[],
	) =>
		app.request("/api/users", {
			method: "POST",
			headers: { "content-type": "application/json", cookie },
			body: JSON.stringify({
				name: "例 四郎",
				email: "invitee@example.com",
				organizationId: care.id,
				roleIds,
			}),
		});

	it("lists the role chosen in the invitation for the invited user", async () => {
		const app = makeApp({
			roles: [ownerRole, superAdminRole, viewerRole],
		});
		const cookie = await signedInAs(app, ownerUser.email);
		const invited = await inviteUser(app, cookie, [viewerRole.id]);
		expect(invited.status).toBe(201);
		const list = await app.request("/api/users", { headers: { cookie } });
		const body = (await list.json()) as {
			users: { email: string; status: string; roleIds: string[] }[];
		};
		expect(
			body.users.find((user) => user.email === "invitee@example.com"),
		).toMatchObject({ status: "invited", roleIds: [viewerRole.id] });
	});

	it("refuses an invitation that grants SuperAdmin", async () => {
		const app = makeApp({
			roles: [ownerRole, superAdminRole, viewerRole],
		});
		const cookie = await signedInAs(app, ownerUser.email);
		const invited = await inviteUser(app, cookie, [superAdminRole.id]);
		expect(invited.status).toBe(403);
		const list = await app.request("/api/users", { headers: { cookie } });
		const body = (await list.json()) as { users: { email: string }[] };
		expect(body.users.map((user) => user.email)).not.toContain(
			"invitee@example.com",
		);
	});
});

describe("user profile fields", () => {
	it("creates and edits organization, position and experience start year, preserving omitted fields", async () => {
		const app = makeApp({ roles: [ownerRole, superAdminRole, viewerRole] });
		const cookie = await signedInAs(app, ownerUser.email);
		const headers = { "content-type": "application/json", cookie };
		const created = await app.request("/api/users", {
			method: "POST",
			headers,
			body: JSON.stringify({
				name: "例 新人",
				email: "profile@example.com",
				organizationId: care.id,
				roleIds: [viewerRole.id],
				position: "主任",
				experienceStartYear: 2020,
			}),
		});
		expect(created.status).toBe(201);
		const { id } = (await created.json()) as { id: string };
		const detail = () =>
			app.request(`/api/users/${id}`, { headers: { cookie } });
		expect(await (await detail()).json()).toMatchObject({
			organizationId: care.id,
			position: "主任",
			experienceStartYear: 2020,
		});
		const edited = await app.request(`/api/users/${id}`, {
			method: "PUT",
			headers,
			body: JSON.stringify({
				organizationId: root.id,
				position: "課長",
				experienceStartYear: 2018,
			}),
		});
		expect(edited.status).toBe(200);
		expect(await (await detail()).json()).toMatchObject({
			organizationId: root.id,
			position: "課長",
			experienceStartYear: 2018,
		});
		const partial = await app.request(`/api/users/${id}`, {
			method: "PUT",
			headers,
			body: JSON.stringify({ name: "例 更新" }),
		});
		expect(partial.status).toBe(200);
		expect(await (await detail()).json()).toMatchObject({
			organizationId: root.id,
			position: "課長",
			experienceStartYear: 2018,
		});
	});

	it("rejects future experience start years on creation and editing without changing the user", async () => {
		const app = makeApp();
		const cookie = await signedInAs(app, ownerUser.email);
		const headers = { "content-type": "application/json", cookie };
		const create = await app.request("/api/users", {
			method: "POST",
			headers,
			body: JSON.stringify({
				name: "未来",
				email: "future@example.com",
				organizationId: care.id,
				roleIds: [],
				experienceStartYear: 9999,
			}),
		});
		expect(create.status).toBe(422);
		const edit = await app.request(`/api/users/${staffUser.id}`, {
			method: "PUT",
			headers,
			body: JSON.stringify({ name: "変更不可", experienceStartYear: 9999 }),
		});
		expect(edit.status).toBe(422);
		const detail = await app.request(`/api/users/${staffUser.id}`, {
			headers: { cookie },
		});
		expect(await detail.json()).toMatchObject({ name: staffUser.name });
	});

	it("imports profile columns and preserves them when a legacy CSV omits them", async () => {
		const app = makeApp({ roles: [ownerRole, superAdminRole, viewerRole] });
		const cookie = await signedInAs(app, ownerUser.email);
		const imported = await importCsv(
			app,
			cookie,
			`${csvHeader.trimEnd()},役職,経験開始年\n例 花子,staff@example.com,業務支援部,閲覧のみ,主任,2020\n例 新人,new@example.com,${root.name},閲覧のみ,課長,2018\n`,
		);
		expect(imported.status).toBe(200);
		const list = async () =>
			(await (
				await app.request("/api/users", { headers: { cookie } })
			).json()) as { users: Array<{ email: string }> };
		expect(
			(await list()).users.find((user) => user.email === "staff@example.com"),
		).toMatchObject({
			organizationId: care.id,
			position: "主任",
			experienceStartYear: 2020,
		});
		expect(
			(await list()).users.find((user) => user.email === "new@example.com"),
		).toMatchObject({
			organizationId: root.id,
			position: "課長",
			experienceStartYear: 2018,
		});
		const legacy = await importCsv(
			app,
			cookie,
			`${csvHeader}例 花子,staff@example.com,${root.name},閲覧のみ\n`,
		);
		expect(legacy.status).toBe(200);
		expect(
			(await list()).users.find((user) => user.email === "staff@example.com"),
		).toMatchObject({
			organizationId: root.id,
			position: "主任",
			experienceStartYear: 2020,
		});
		const future = await importCsv(
			app,
			cookie,
			`${csvHeader.trimEnd()},役職,経験開始年\n未来,future@example.com,${root.name},閲覧のみ,主任,9999\n`,
		);
		expect(future.status).toBe(422);
		expect(
			(await list()).users.find((user) => user.email === "future@example.com"),
		).toBeUndefined();
	});
});

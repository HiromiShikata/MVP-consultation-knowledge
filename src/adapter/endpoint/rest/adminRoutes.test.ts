import { describe, expect, it } from "vitest";
import type { User } from "../../../domain/entity/User";
import type { UserRoleGrant } from "../../../domain/entity/UserRoleGrant";
import { makeApp, superAdminRole, tenant } from "./testApp";

const superAdminUser: User = {
	id: "user-super-admin",
	tenantId: tenant.id,
	name: "例 次郎",
	email: "super-admin@example.com",
	organizationId: null,
	status: "active",
	passwordHash: "password:example-password",
	lastLoginAtIso: null,
};

const superAdminGrants: UserRoleGrant[] = [
	{ userId: superAdminUser.id, roleId: superAdminRole.id },
];

async function superAdminCookie(app: ReturnType<typeof makeApp>) {
	const response = await app.request("/api/login", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			email: superAdminUser.email,
			password: "example-password",
		}),
	});
	const setCookie = response.headers.get("set-cookie") ?? "";
	const match = setCookie.match(/knowledge_session=[^;]+/);
	if (match === null) throw new Error("super admin login failed");
	return match[0];
}

function createTenantRequest(
	cookie: string,
	body: Record<string, string>,
): Request {
	return new Request("http://localhost/api/admin/tenants", {
		method: "POST",
		headers: { "content-type": "application/json", cookie },
		body: JSON.stringify(body),
	});
}

async function tenantSlugs(app: ReturnType<typeof makeApp>, cookie: string) {
	const response = await app.request("/api/admin/tenants", {
		headers: { cookie },
	});
	const json = (await response.json()) as { tenants: { slug: string }[] };
	return json.tenants.map((row) => row.slug);
}

describe("POST /api/admin/tenants owner email validation", () => {
	const validBody = {
		slug: "new-tenant",
		companyName: "新しい会社",
		industry: "事務",
		ownerName: "例 三郎",
	};

	it.each([
		{
			name: "malformed owner email is rejected before any tenant is saved",
			ownerEmail: "not-an-email",
			expectedStatus: 422,
			expectedCode: "invalidEmail",
			tenantSaved: false,
		},
		{
			name: "well-formed owner email creates the tenant",
			ownerEmail: "owner-new@example.com",
			expectedStatus: 201,
			expectedCode: null,
			tenantSaved: true,
		},
	])(
		"$name",
		async ({ ownerEmail, expectedStatus, expectedCode, tenantSaved }) => {
			const app = makeApp({
				users: [superAdminUser],
				grants: superAdminGrants,
			});
			const cookie = await superAdminCookie(app);

			const response = await app.request(
				createTenantRequest(cookie, { ...validBody, ownerEmail }),
			);
			expect(response.status).toBe(expectedStatus);
			if (expectedCode !== null) {
				expect(await response.json()).toEqual({
					error: { code: expectedCode },
				});
			}

			const slugs = await tenantSlugs(app, cookie);
			expect(slugs.includes(validBody.slug)).toBe(tenantSaved);
		},
	);

	it("a rejected owner email leaves the slug free for a retry", async () => {
		const app = makeApp({
			users: [superAdminUser],
			grants: superAdminGrants,
		});
		const cookie = await superAdminCookie(app);

		const rejected = await app.request(
			createTenantRequest(cookie, {
				...validBody,
				ownerEmail: "not-an-email",
			}),
		);
		expect(rejected.status).toBe(422);

		const retried = await app.request(
			createTenantRequest(cookie, {
				...validBody,
				ownerEmail: "owner-new@example.com",
			}),
		);
		expect(retried.status).toBe(201);
	});
});

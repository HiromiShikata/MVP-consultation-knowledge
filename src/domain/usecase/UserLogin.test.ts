import { describe, expect, it } from "vitest";
import { UserLogin } from "./UserLogin";
import {
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	FixedClock,
} from "./testing/inMemoryRepositories";
import type { User } from "../entity/User";
import type { Tenant } from "../entity/Tenant";
import { hashPassword } from "../entity/UserPassword";

const tenant: Tenant = {
	id: "t1",
	slug: "sample-kintai",
	companyName: "勤怠サービス（見本）",
	status: "active",
};
const user = (overrides: Partial<User> = {}): User => ({
	id: "u1",
	tenantId: "t1",
	name: "A",
	email: "owner@example.com",
	organizationId: null,
	status: "active",
	passwordHash: "hash:secret",
	...overrides,
});
const deps = (
	users: User[] = [user()],
	tenants: Tenant[] = [tenant],
	withTestVerifier = true,
	superAdminUserIds: string[] = [],
) => ({
	users: new InMemoryUserRepository(users),
	sessions: new InMemorySessionRepository(),
	tenants: new InMemoryTenantRepository(tenants),
	clock: new FixedClock("2026-01-01T00:00:00.000Z"),
	newSessionToken: () => "session-token",
	hashToken: async (value: string) => `hash:${value}`,
	isSuperAdmin: async (value: { id: string }) =>
		superAdminUserIds.includes(value.id),
	...(withTestVerifier
		? {
				verifyPassword: async (value: string, hashed: string) =>
					hashed === `hash:${value}`,
			}
		: {}),
});

describe("UserLogin", () => {
	it.each([
		["unknown email", "not-a-real-user@example.com", "secret"],
		["wrong password", "owner@example.com", "wrong"],
	])(
		"returns invalidCredentials for %s without enumeration",
		async (_label, email, password) => {
			const result = await UserLogin(
				{ ...deps(), hashToken: async () => "hash:session-token" },
				{ email, password },
			);
			expect(result).toEqual({ ok: false, reason: "invalidCredentials" });
		},
	);
	it("rejects a suspended user after correct password", async () => {
		expect(
			await UserLogin(
				{
					...deps([user({ status: "suspended" })]),
					hashToken: async () => "hash:session-token",
				},
				{
					email: "owner@example.com",
					password: "secret",
				},
			),
		).toEqual({ ok: false, reason: "userSuspended" });
	});
	it("lets a SuperAdmin log in to a stopped tenant", async () => {
		const result = await UserLogin(
			{
				...deps([user()], [{ ...tenant, status: "stopped" }], true, ["u1"]),
				hashToken: async () => "hash:session-token",
			},
			{ email: "owner@example.com", password: "secret" },
		);
		expect(result).toEqual({
			ok: true,
			sessionToken: "session-token",
			userId: "u1",
		});
	});
	it("rejects a non-SuperAdmin login for a stopped tenant", async () => {
		expect(
			await UserLogin(
				{
					...deps([user()], [{ ...tenant, status: "stopped" }]),
					hashToken: async () => "hash:session-token",
				},
				{
					email: "owner@example.com",
					password: "secret",
				},
			),
		).toEqual({ ok: false, reason: "tenantStopped" });
	});
	it("saves a twelve-hour UTC session on success", async () => {
		const d = deps();
		const result = await UserLogin(
			{ ...d, hashToken: async () => "hash:session-token" },
			{
				email: "owner@example.com",
				password: "secret",
			},
		);
		expect(result).toEqual({
			ok: true,
			sessionToken: "session-token",
			userId: "u1",
		});
		expect(await d.sessions.findByTokenHash("hash:session-token")).toEqual({
			tokenHash: "hash:session-token",
			userId: "u1",
			tenantId: "t1",
			expiresAtIso: "2026-01-01T12:00:00.000Z",
		});
	});
	it("rejects duplicate matching credentials across tenants", async () => {
		expect(
			await UserLogin(
				{
					...deps([user(), user({ id: "u2", tenantId: "other" })]),
					hashToken: async () => "hash:session-token",
				},
				{
					email: "owner@example.com",
					password: "secret",
				},
			),
		).toEqual({ ok: false, reason: "invalidCredentials" });
	});
	it("does not authenticate the hash shortcut with the default verifier", async () => {
		const result = await UserLogin(deps([user()], [tenant], false), {
			email: user().email,
			password: "secret",
		});
		expect(result).toEqual({ ok: false, reason: "invalidCredentials" });
	});
	it("authenticates a real PBKDF2 password hash with the default verifier", async () => {
		const passwordHash = await hashPassword("secret");
		const result = await UserLogin(
			{
				...deps([user({ passwordHash })], [tenant], false),
				hashToken: async () => "hash:session-token",
			},
			{ email: user().email, password: "secret" },
		);
		expect(result).toEqual({
			ok: true,
			sessionToken: "session-token",
			userId: "u1",
		});
	});
});

import { describe, expect, it } from "vitest";
import { UserInvitationAccept } from "./UserInvitationAccept";
import { UserInvite } from "./UserInvite";
import { UserInvitationRevoke } from "./UserInvitationRevoke";
import {
	InMemoryInvitationRepository,
	InMemoryOrganizationRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
	FixedClock,
} from "./testing/inMemoryRepositories";
import type { Invitation } from "../entity/Invitation";
import type { User } from "../entity/User";

const existing: User = {
	id: "u1",
	tenantId: "t1",
	name: "Old",
	email: "owner@example.com",
	organizationId: null,
	status: "active",
	passwordHash: null,
};
const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
	tokenHash: "hash:invite",
	tenantId: "t1",
	email: "staff@example.com",
	roleIds: ["r1"],
	expiresAtIso: "2026-01-02T00:00:00.000Z",
	acceptedAtIso: null,
	revokedAtIso: null,
	...overrides,
});

describe("UserInvite", () => {
	it.each([
		["emailAlreadyRegistered", "owner@example.com"],
		["invalidEmail", "not-an-email"],
	])("returns %s", async (reason, email) => {
		const users = new InMemoryUserRepository([existing]);
		expect(
			await UserInvite(
				{
					invitations: new InMemoryInvitationRepository(),
					users,
					organizations: new InMemoryOrganizationRepository(),
					grants: new InMemoryUserRoleGrantRepository(),
					clock: new FixedClock("2026-01-01T00:00:00.000Z"),
					newInvitationToken: () => "invite-token",
					hashToken: async (value: string) => `hash:${value}`,
				},
				{
					tenantId: "t1",
					email,
					name: "New",
					organizationId: null,
					roleIds: [],
					expiresInHours: 24,
				},
			),
		).toEqual({ ok: false, reason });
	});
	it("creates an active user and stores only the invitation token hash", async () => {
		const invitations = new InMemoryInvitationRepository();
		const users = new InMemoryUserRepository();
		const result = await UserInvite(
			{
				invitations,
				users,
				organizations: new InMemoryOrganizationRepository(),
				grants: new InMemoryUserRoleGrantRepository(),
				clock: new FixedClock("2026-01-01T00:00:00.000Z"),
				newInvitationToken: () => "invite-token",
				hashToken: async (value: string) => `hash:${value}`,
			},
			{
				tenantId: "t1",
				email: "staff@example.com",
				name: "New",
				organizationId: null,
				roleIds: ["r1"],
				expiresInHours: 24,
			},
		);
		const [savedUser] = await users.listByTenant("t1");
		expect(result).toEqual({
			ok: true,
			invitationToken: "invite-token",
			userId: savedUser?.id,
		});
		expect([...invitations.rows.keys()]).toEqual(["hash:invite-token"]);
		expect((await users.listByTenant("t1"))[0]).toMatchObject({
			email: "staff@example.com",
			status: "active",
			passwordHash: null,
		});
	});
});

describe("UserInvitationAccept", () => {
	it.each([
		["invitationNotFound", invitation({}), "good-password"],
		[
			"invitationExpired",
			invitation({ expiresAtIso: "2025-12-31T23:59:59.000Z" }),
			"good-password",
		],
		[
			"invitationAlreadyAccepted",
			invitation({ acceptedAtIso: "2026-01-01T01:00:00.000Z" }),
			"good-password",
		],
		[
			"invitationRevoked",
			invitation({ revokedAtIso: "2026-01-01T00:30:00.000Z" }),
			"good-password",
		],
		["passwordTooShort", invitation(), "short"],
	])("returns %s", async (reason, row, password) => {
		const invitations = new InMemoryInvitationRepository(
			reason === "invitationNotFound" ? [] : [row],
		);
		const result = await UserInvitationAccept(
			{
				invitations,
				users: new InMemoryUserRepository([
					existing,
					{ ...existing, email: "staff@example.com" },
				]),
				hashToken: async () => "hash:invite",
				clock: new FixedClock("2026-01-01T00:00:00.000Z"),
				hashPassword: async () => "hashed",
			},
			{ invitationToken: "invite", password },
		);
		expect(result).toEqual({ ok: false, reason });
	});
	it("sets the matching user's password and acceptance timestamp, then rejects reuse", async () => {
		const invitations = new InMemoryInvitationRepository([invitation()]);
		const users = new InMemoryUserRepository([
			{ ...existing, email: "staff@example.com" },
		]);
		const deps = {
			invitations,
			users,
			hashToken: async () => "hash:invite",
			clock: new FixedClock("2026-01-01T00:00:00.000Z"),
			hashPassword: async () => "hashed",
		};
		expect(
			await UserInvitationAccept(deps, {
				invitationToken: "invite",
				password: "long-enough-password",
			}),
		).toEqual({ ok: true, userId: "u1" });
		expect((await users.findById("u1"))?.passwordHash).toBe("hashed");
		expect(
			(await invitations.findByTokenHash("hash:invite"))?.acceptedAtIso,
		).toBe("2026-01-01T00:00:00.000Z");
		expect(
			await UserInvitationAccept(deps, {
				invitationToken: "invite",
				password: "long-enough-password",
			}),
		).toEqual({ ok: false, reason: "invitationAlreadyAccepted" });
	});
	it("keeps the grants an administrator set after the invitation was created", async () => {
		const invitations = new InMemoryInvitationRepository([invitation()]);
		const users = new InMemoryUserRepository([
			{ ...existing, email: "staff@example.com" },
		]);
		const grants = new InMemoryUserRoleGrantRepository([
			{
				userId: "u1",
				roleId: "r2",
				viewableOrganizationIds: [],
				includeChildren: true,
			},
		]);
		expect(
			await UserInvitationAccept(
				{
					invitations,
					users,
					hashToken: async () => "hash:invite",
					clock: new FixedClock("2026-01-01T00:00:00.000Z"),
					hashPassword: async () => "hashed",
					grants,
				},
				{ invitationToken: "invite", password: "long-enough-password" },
			),
		).toEqual({ ok: true, userId: "u1" });
		expect(
			(await grants.listByUser("u1")).map((grant) => grant.roleId),
		).toEqual(["r2"]);
	});
	it("rejects accepting an invitation for a user who already has a password", async () => {
		const invitations = new InMemoryInvitationRepository([invitation()]);
		const users = new InMemoryUserRepository([
			{
				...existing,
				email: "staff@example.com",
				passwordHash: "set",
			},
		]);
		expect(
			await UserInvitationAccept(
				{
					invitations,
					users,
					hashToken: async () => "hash:invite",
					clock: new FixedClock("2026-01-01T00:00:00.000Z"),
				},
				{ invitationToken: "invite", password: "long-enough-password" },
			),
		).toEqual({ ok: false, reason: "userAlreadyHasPassword" });
	});
});

describe("UserInvitationRevoke", () => {
	it("revokes only the pending invitations of the given email in the tenant", async () => {
		const pending = invitation({ tokenHash: "hash:pending" });
		const accepted = invitation({
			tokenHash: "hash:accepted",
			acceptedAtIso: "2025-12-31T12:00:00.000Z",
		});
		const otherEmail = invitation({
			tokenHash: "hash:other",
			email: "other@example.com",
		});
		const invitations = new InMemoryInvitationRepository([
			pending,
			accepted,
			otherEmail,
		]);
		expect(
			await UserInvitationRevoke(
				{ invitations, clock: new FixedClock("2026-01-01T00:00:00.000Z") },
				{ tenantId: "t1", email: "staff@example.com" },
			),
		).toEqual({ ok: true, revokedCount: 1 });
		expect(
			(await invitations.findByTokenHash("hash:pending"))?.revokedAtIso,
		).toBe("2026-01-01T00:00:00.000Z");
		expect(
			(await invitations.findByTokenHash("hash:accepted"))?.revokedAtIso,
		).toBeNull();
		expect(
			(await invitations.findByTokenHash("hash:other"))?.revokedAtIso,
		).toBeNull();
	});
});

describe("UserInvitationAccept concurrent acceptance", () => {
	it("lets exactly one of two simultaneous accepts set the password", async () => {
		const invitations = new InMemoryInvitationRepository([invitation()]);
		const users = new InMemoryUserRepository([
			{ ...existing, email: "staff@example.com" },
		]);
		const deps = (hashed: string) => ({
			invitations,
			users,
			hashToken: async () => "hash:invite",
			clock: new FixedClock("2026-01-01T00:00:00.000Z"),
			hashPassword: async () => hashed,
		});
		const [first, second] = await Promise.all([
			UserInvitationAccept(deps("hash:first"), {
				invitationToken: "invite",
				password: "first-password",
			}),
			UserInvitationAccept(deps("hash:second"), {
				invitationToken: "invite",
				password: "second-password",
			}),
		]);
		const outcomes = [first, second].map((result) => result.ok);
		expect(outcomes.filter(Boolean)).toHaveLength(1);
		const winner = first.ok ? "hash:first" : "hash:second";
		const loser = first.ok ? second : first;
		expect(loser).toEqual({ ok: false, reason: "invitationAlreadyAccepted" });
		expect((await users.findById("u1"))?.passwordHash).toBe(winner);
	});

	it("frees the invitation for a retry when the password cannot be saved", async () => {
		const invitations = new InMemoryInvitationRepository([invitation()]);
		const users = new InMemoryUserRepository([
			{ ...existing, email: "staff@example.com" },
		]);
		const originalSave = users.save.bind(users);
		let failNextSave = true;
		users.save = async (user: User) => {
			if (failNextSave) {
				failNextSave = false;
				throw new Error("transient save failure");
			}
			return originalSave(user);
		};
		const deps = {
			invitations,
			users,
			hashToken: async () => "hash:invite",
			clock: new FixedClock("2026-01-01T00:00:00.000Z"),
			hashPassword: async () => "hash:password",
		};
		await expect(
			UserInvitationAccept(deps, {
				invitationToken: "invite",
				password: "first-password",
			}),
		).rejects.toThrow("transient save failure");
		await expect(
			UserInvitationAccept(deps, {
				invitationToken: "invite",
				password: "first-password",
			}),
		).resolves.toEqual({ ok: true, userId: "u1" });
		expect((await users.findById("u1"))?.passwordHash).toBe("hash:password");
	});
});

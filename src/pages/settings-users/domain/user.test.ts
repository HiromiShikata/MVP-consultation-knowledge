import { describe, expect, it } from "vitest";
import {
	filterUsers,
	invitationUrl,
	lastUsedLabelOf,
	nextStatusFor,
	type UserSummary,
	type UserStatus,
} from "./user";

const user = (
	id: string,
	name: string,
	email: string,
	organizationId: string | null,
	status: UserStatus = "active",
): UserSummary => ({
	id,
	name,
	email,
	organizationId,
	position: null,
	experienceStartYear: null,
	status,
	lastLoginAtIso: null,
	roleIds: [],
});

const users = [
	user("u1", "山田 花子", "hanako@example.com", "o1"),
	user("u2", "佐藤 次郎", "jiro@example.com", "o2", "invited"),
	user("u3", "Tanaka Ken", "ken@example.com", "o1"),
];

describe("filterUsers", () => {
	it.each([
		{
			name: "no filter",
			query: "",
			organizationId: "",
			ids: ["u1", "u2", "u3"],
		},
		{ name: "name fragment", query: "佐藤", organizationId: "", ids: ["u2"] },
		{
			name: "email fragment ignoring case",
			query: "KEN@",
			organizationId: "",
			ids: ["u3"],
		},
		{
			name: "organization only",
			query: "",
			organizationId: "o1",
			ids: ["u1", "u3"],
		},
		{
			name: "query and organization together",
			query: "花子",
			organizationId: "o2",
			ids: [],
		},
		{
			name: "status only",
			query: "",
			organizationId: "",
			status: "invited",
			ids: ["u2"],
		},
	])("filters by $name", ({ query, organizationId, ids, status }) => {
		expect(
			filterUsers(users, { query, organizationId, status }).map(
				(row) => row.id,
			),
		).toEqual(ids);
	});
});

describe("nextStatusFor", () => {
	it.each([
		{ status: "active" as UserStatus, next: "suspended" },
		{ status: "suspended" as UserStatus, next: "active" },
		{ status: "invited" as UserStatus, next: "suspended" },
	])("moves $status to $next", ({ status, next }) => {
		expect(nextStatusFor(status)).toBe(next);
	});
});

describe("invitationUrl", () => {
	it("joins the origin and the invitation path", () => {
		expect(invitationUrl("https://example.com", "/invitations/abc")).toBe(
			"https://example.com/invitations/abc",
		);
	});
});

describe("lastUsedLabelOf", () => {
	const formatDateTime = (iso: string) => `formatted ${iso}`;
	it.each([
		{
			status: "active" as const,
			lastLoginAtIso: "2027-01-27T00:14:00Z",
			expected: "formatted 2027-01-27T00:14:00Z",
		},
		{ status: "suspended" as const, lastLoginAtIso: null, expected: "—" },
		{ status: "invited" as const, lastLoginAtIso: null, expected: "—" },
	])(
		"labels a $status user whose last login is $lastLoginAtIso as $expected",
		({ status, lastLoginAtIso, expected }) => {
			expect(lastUsedLabelOf({ status, lastLoginAtIso }, formatDateTime)).toBe(
				expected,
			);
		},
	);
});

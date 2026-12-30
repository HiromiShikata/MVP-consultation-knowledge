import { describe, expect, it } from "vitest";
import { TENANT_AUDIT_ACTIONS } from "../../../domain/entity/TenantAuditLog";
import {
	auditActionLabel,
	auditTargetName,
	auditTargetTypeLabel,
	auditUserName,
} from "./auditLogAction";

describe("auditActionLabel", () => {
	it.each([
		{ action: "roleCreate", label: "ロールを作成" },
		{ action: "userGrantsUpdate", label: "利用者の権限を更新" },
		{ action: "login", label: "ログイン" },
		{ action: "organizationCreate", label: "組織を作成" },
		{ action: "someFutureAction", label: "someFutureAction" },
	])("labels $action as $label", ({ action, label }) => {
		expect(auditActionLabel(action)).toBe(label);
	});

	it("gives every recorded action a Japanese label", () => {
		const unlabeled = TENANT_AUDIT_ACTIONS.filter(
			(action) => auditActionLabel(action) === action,
		);
		expect(unlabeled).toEqual([]);
	});
});

describe("auditTargetTypeLabel", () => {
	it.each([
		{ targetType: "user", label: "利用者" },
		{ targetType: "session", label: "セッション" },
		{ targetType: "unknownType", label: "unknownType" },
	])("labels $targetType as $label", ({ targetType, label }) => {
		expect(auditTargetTypeLabel(targetType)).toBe(label);
	});
});

describe("audit log names", () => {
	const sources = {
		users: [{ id: "u1", name: "青木" }],
		roles: [{ id: "r1", name: "確認担当" }],
		organizations: [{ id: "o1", name: "本社" }],
	};

	it.each([
		{
			name: "a tenant user",
			userId: "u1",
			users: sources.users,
			label: "青木",
		},
		{
			name: "a user outside the tenant",
			userId: "super",
			users: sources.users,
			label: "全テナント管理者",
		},
		{ name: "users still loading", userId: "u1", users: null, label: "" },
	])("names $name", ({ userId, users, label }) => {
		expect(auditUserName(userId, users)).toBe(label);
	});

	it.each([
		{ targetType: "user", targetId: "u1", label: "青木" },
		{ targetType: "invitation", targetId: "u1", label: "青木" },
		{ targetType: "role", targetId: "r1", label: "確認担当" },
		{ targetType: "organization", targetId: "o1", label: "本社" },
		{ targetType: "role", targetId: "deleted-role", label: "deleted-role" },
		{ targetType: "session", targetId: null, label: null },
	])(
		"names the $targetType target $targetId",
		({ targetType, targetId, label }) => {
			expect(auditTargetName({ targetType, targetId }, sources)).toBe(label);
		},
	);
});

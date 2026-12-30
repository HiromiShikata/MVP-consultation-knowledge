import type { Meta, StoryObj } from "@storybook/react-vite";
import AuditLogTable from "./AuditLogTable";

const meta: Meta<typeof AuditLogTable> = {
	title: "SettingsAuditLog/AuditLogTable",
	component: AuditLogTable,
	args: {
		nameSources: {
			users: [{ id: "u1", name: "例 花子" }],
			roles: [{ id: "r1", name: "確認担当" }],
			organizations: [{ id: "o1", name: "本社" }],
		},
		items: [
			{
				id: "a1",
				userId: "u1",
				action: "roleCreate",
				targetType: "role",
				targetId: "r1",
				occurredAtIso: "2026-12-01T01:00:00.000Z",
				clientIp: "192.0.2.10",
			},
		],
	},
};

export default meta;

export const Default: StoryObj<typeof AuditLogTable> = {};

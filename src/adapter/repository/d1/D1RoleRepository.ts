import type { PermissionKey } from "../../../domain/entity/Permission";
import type { Role, RoleViewScope } from "../../../domain/entity/Role";
import type { RoleRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	id: string;
	tenant_id: string;
	name: string;
	fixed: Role["fixed"];
	permissions_json: string;
	view_scope_kind: RoleViewScope["kind"];
	view_organization_ids_json: string;
	view_include_children: number;
};

const COLUMNS =
	"id, tenant_id, name, fixed, permissions_json, view_scope_kind, view_organization_ids_json, view_include_children";

function mapRow(row: Row): Role {
	const viewScope: RoleViewScope =
		row.view_scope_kind === "selectedOrganizations"
			? {
					kind: "selectedOrganizations",
					organizationIds: JSON.parse(
						row.view_organization_ids_json,
					) as string[],
					includeChildren: row.view_include_children === 1,
				}
			: { kind: row.view_scope_kind };
	return {
		id: row.id,
		tenantId: row.tenant_id,
		name: row.name,
		fixed: row.fixed,
		permissions: JSON.parse(row.permissions_json) as PermissionKey[],
		viewScope,
	};
}

export class D1RoleRepository implements RoleRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async listByTenant(tenantId: string) {
		const result = await this.db
			.prepare(`SELECT ${COLUMNS} FROM roles WHERE tenant_id = ? ORDER BY id`)
			.bind(tenantId)
			.all<Row>();
		return result.results.map(mapRow);
	}

	async findById(roleId: string) {
		const row = await this.db
			.prepare(`SELECT ${COLUMNS} FROM roles WHERE id = ?`)
			.bind(roleId)
			.first<Row>();
		return row ? mapRow(row) : null;
	}

	async save(role: Role) {
		const scope = role.viewScope;
		await this.db
			.prepare(
				`INSERT INTO roles (id, tenant_id, name, fixed, permissions_json, view_scope_kind, view_organization_ids_json, view_include_children)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET name = excluded.name, permissions_json = excluded.permissions_json, view_scope_kind = excluded.view_scope_kind, view_organization_ids_json = excluded.view_organization_ids_json, view_include_children = excluded.view_include_children`,
			)
			.bind(
				role.id,
				role.tenantId,
				role.name,
				role.fixed,
				JSON.stringify(role.permissions),
				scope.kind,
				JSON.stringify(
					scope.kind === "selectedOrganizations" ? scope.organizationIds : [],
				),
				scope.kind === "selectedOrganizations" && scope.includeChildren ? 1 : 0,
			)
			.run();
	}

	async delete(roleId: string) {
		await this.db.prepare("DELETE FROM roles WHERE id = ?").bind(roleId).run();
	}
}

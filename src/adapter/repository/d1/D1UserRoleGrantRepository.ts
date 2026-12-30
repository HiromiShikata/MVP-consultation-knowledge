import type { UserRoleGrant } from "../../../domain/entity/UserRoleGrant";
import type { UserRoleGrantRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	user_id: string;
	role_id: string;
};

export class D1UserRoleGrantRepository implements UserRoleGrantRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async listByUser(userId: string) {
		const result = await this.db
			.prepare(
				"SELECT user_id, role_id FROM user_role_grants WHERE user_id = ?",
			)
			.bind(userId)
			.all<Row>();
		return result.results.map((row) => ({
			userId: row.user_id,
			roleId: row.role_id,
		}));
	}

	async replaceByUser(userId: string, grants: UserRoleGrant[]) {
		await this.db
			.prepare("DELETE FROM user_role_grants WHERE user_id = ?")
			.bind(userId)
			.run();
		for (const grant of grants)
			await this.db
				.prepare(
					"INSERT INTO user_role_grants (user_id, tenant_id, role_id) SELECT ?, tenant_id, ? FROM users WHERE id = ?",
				)
				.bind(userId, grant.roleId, userId)
				.run();
	}

	async deleteByRole(roleId: string) {
		await this.db
			.prepare("DELETE FROM user_role_grants WHERE role_id = ?")
			.bind(roleId)
			.run();
	}
}

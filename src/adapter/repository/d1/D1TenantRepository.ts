import type { Tenant } from "../../../domain/entity/Tenant";
import type { TenantRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	id: string;
	slug: string;
	company_name: string;
	industry: string | null;
	consultation_retention_days: number;
	minimum_experience_years: number;
	status: Tenant["status"];
};

type UsageRow = {
	created_at: string;
	organization_count: number;
	user_count: number;
	consultation_count: number;
};

const COLUMNS =
	"id, slug, company_name, industry, consultation_retention_days, minimum_experience_years, status";

function mapRow(row: Row): Tenant {
	return {
		id: row.id,
		slug: row.slug,
		companyName: row.company_name,
		industry: row.industry,
		retentionDays: row.consultation_retention_days,
		minimumExperienceYears: row.minimum_experience_years,
		status: row.status,
	};
}

export class D1TenantRepository implements TenantRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async list() {
		const result = await this.db
			.prepare(`SELECT ${COLUMNS} FROM tenants ORDER BY id`)
			.bind()
			.all<Row>();
		return result.results.map(mapRow);
	}

	async findBySlug(slug: string) {
		const row = await this.db
			.prepare(`SELECT ${COLUMNS} FROM tenants WHERE slug = ?`)
			.bind(slug)
			.first<Row>();
		return row ? mapRow(row) : null;
	}

	async findById(tenantId: string) {
		const row = await this.db
			.prepare(`SELECT ${COLUMNS} FROM tenants WHERE id = ?`)
			.bind(tenantId)
			.first<Row>();
		return row ? mapRow(row) : null;
	}

	async findUsageBySlug(slug: string) {
		const row = await this.db
			.prepare(
				`SELECT t.created_at AS created_at,
					(SELECT COUNT(*) FROM organizations o WHERE o.tenant_id = t.id) AS organization_count,
					(SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id) AS user_count,
					(SELECT COUNT(*) FROM consultations c WHERE c.tenant_id = t.id AND c.purged_at IS NULL) AS consultation_count
				 FROM tenants t WHERE t.slug = ?`,
			)
			.bind(slug)
			.first<UsageRow>();
		return row
			? {
					createdAtIso: row.created_at,
					organizationCount: row.organization_count,
					userCount: row.user_count,
					consultationCount: row.consultation_count,
				}
			: null;
	}

	async save(tenant: Tenant) {
		await this.db
			.prepare(
				`INSERT INTO tenants (id, slug, company_name, industry, consultation_retention_days, minimum_experience_years, status, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET company_name = excluded.company_name, industry = excluded.industry, consultation_retention_days = excluded.consultation_retention_days, minimum_experience_years = excluded.minimum_experience_years, status = excluded.status`,
			)
			.bind(
				tenant.id,
				tenant.slug,
				tenant.companyName,
				tenant.industry,
				tenant.retentionDays,
				tenant.minimumExperienceYears ?? 3,
				tenant.status,
				new Date().toISOString(),
			)
			.run();
	}
}

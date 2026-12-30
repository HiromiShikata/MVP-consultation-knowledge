import type { Organization } from "../entity/Organization";
import type { OrganizationRepository } from "./adapter-interface/repository";

export async function OrganizationSave(
	deps: { organizations: OrganizationRepository },
	input: {
		tenantId: string;
		id: string | null;
		name: string;
		parentId: string | null;
	},
) {
	if (!input.name) return { ok: false as const, reason: "nameEmpty" as const };
	const current = await deps.organizations.listByTenant(input.tenantId);
	if (
		current.some(
			(organization) =>
				organization.name === input.name && organization.id !== input.id,
		)
	)
		return { ok: false as const, reason: "nameTaken" as const };
	if (
		input.parentId !== null &&
		!current.some((organization) => organization.id === input.parentId)
	)
		return { ok: false as const, reason: "invalidReference" as const };
	if (
		input.id !== null &&
		!current.some((organization) => organization.id === input.id)
	)
		return { ok: false as const, reason: "notFound" as const };
	if (input.id !== null && input.parentId === input.id)
		return { ok: false as const, reason: "invalidReference" as const };
	const organization: Organization = {
		id: input.id ?? crypto.randomUUID(),
		tenantId: input.tenantId,
		name: input.name,
		parentId: input.parentId,
	};
	const next = current.filter((candidate) => candidate.id !== organization.id);
	next.push(organization);
	await deps.organizations.replaceAllByTenant(input.tenantId, next);
	return { ok: true as const, organization };
}

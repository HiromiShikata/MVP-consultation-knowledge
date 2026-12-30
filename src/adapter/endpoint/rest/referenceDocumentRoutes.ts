import { Hono } from "hono";
import type { ReferenceDocumentKind } from "../../../domain/consultation/types";
import type { PermissionKey } from "../../../domain/entity/Permission";
import {
	REFERENCE_DOCUMENT_CONTENT_TYPES,
	ReferenceDocumentCreate,
	REFERENCE_DOCUMENT_KINDS,
} from "../../../domain/usecase/referenceDocumentCreate";
import {
	REFERENCE_DOCUMENT_TABS,
	type ReferenceDocumentTab,
	ReferenceDocumentListQuery,
} from "../../../domain/usecase/referenceDocumentList";
import { ReferenceDocumentDetailQuery } from "../../../domain/usecase/referenceDocumentDetail";
import { createAuth, errorResponse, readJson } from "./auth";
import type { KnowledgeDeps } from "./restTypes";

const READ_PERMISSIONS: readonly PermissionKey[] = [
	"recordConsultation",
	"reviewConsultation",
	"askQuestion",
	"manageReferenceDocuments",
];

const PAGE_LIMIT_MAX = 100;
const PAGE_LIMIT_DEFAULT = 20;

const parseIntegerParameter = (
	raw: string | undefined,
	options: { fallback: number; min: number; max: number },
): number | null => {
	if (raw === undefined) return options.fallback;
	if (!/^\d+$/.test(raw)) return null;
	const value = Number(raw);
	return value >= options.min && value <= options.max ? value : null;
};

const isContentType = (
	value: unknown,
): value is (typeof REFERENCE_DOCUMENT_CONTENT_TYPES)[number] =>
	typeof value === "string" &&
	(REFERENCE_DOCUMENT_CONTENT_TYPES as readonly string[]).includes(value);

const isKind = (value: unknown): value is ReferenceDocumentKind =>
	typeof value === "string" &&
	(REFERENCE_DOCUMENT_KINDS as readonly string[]).includes(value);

const isTab = (value: string): value is ReferenceDocumentTab =>
	(REFERENCE_DOCUMENT_TABS as readonly string[]).includes(value);

const isSafeUrl = (value: string): boolean => {
	try {
		const parsed = new URL(value);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
};

export function createReferenceDocumentRoutes(deps: KnowledgeDeps) {
	const app = new Hono();
	const auth = createAuth(deps);

	async function visibleOrganizationIds(
		current: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
		permissions: readonly PermissionKey[],
	) {
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		const ids = new Set<string>();
		for (const organization of organizations)
			for (const permission of permissions)
				if (
					await auth.permittedForOrganization(
						current,
						permission,
						organization.id,
					)
				) {
					ids.add(organization.id);
					break;
				}
		return { organizations, ids };
	}

	async function readableOrganizationIds(
		current: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
	) {
		const result = await visibleOrganizationIds(current, READ_PERMISSIONS);
		if (
			current.user.organizationId !== null &&
			(await hasOwnConsultationsReadRole(current))
		)
			result.ids.add(current.user.organizationId);
		return result;
	}

	async function hasOwnConsultationsReadRole(
		current: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
	) {
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		return grants.some((grant) =>
			roles.some(
				(role) =>
					role.id === grant.roleId &&
					role.fixed === null &&
					role.viewScope.kind === "ownConsultations" &&
					role.permissions.some((permission) =>
						READ_PERMISSIONS.includes(permission),
					),
			),
		);
	}

	async function canRead(
		current: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
	) {
		for (const permission of READ_PERMISSIONS)
			if (await auth.permitted(current, permission)) return true;
		return false;
	}

	app.get("/reference-documents", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canRead(current)))
			return errorResponse(context, "forbidden", 403);
		const tab = context.req.query("tab") ?? "all";
		const limit = parseIntegerParameter(context.req.query("limit"), {
			fallback: PAGE_LIMIT_DEFAULT,
			min: 1,
			max: PAGE_LIMIT_MAX,
		});
		const offset = parseIntegerParameter(context.req.query("offset"), {
			fallback: 0,
			min: 0,
			max: Number.MAX_SAFE_INTEGER,
		});
		if (!isTab(tab) || limit === null || offset === null)
			return errorResponse(context, "invalidRequest", 400);
		const { organizations, ids } = await readableOrganizationIds(current);
		const documents = await deps.referenceDocuments.listByTenant(
			current.tenant.id,
		);
		const result = ReferenceDocumentListQuery({
			documents,
			organizations,
			visibleOrganizationIds: ids,
			tab,
			query: context.req.query("q") ?? "",
			limit,
			offset,
		});
		return context.json(result, 200);
	});

	app.post("/reference-documents", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageReferenceDocuments")))
			return errorResponse(context, "forbidden", 403);
		const body = await readJson(context);
		const {
			name,
			kind,
			organizationId,
			sharedToChildOrganizations,
			contentType,
			text,
			version,
			issuingDepartment,
			lastUpdatedAt,
			url,
			previousReferenceDocumentId,
		} = body;
		if (
			![
				version,
				issuingDepartment,
				lastUpdatedAt,
				url,
				previousReferenceDocumentId,
			].every((value) => value == null || typeof value === "string") ||
			(typeof url === "string" && url.trim() !== "" && !isSafeUrl(url)) ||
			typeof name !== "string" ||
			!isKind(kind) ||
			typeof organizationId !== "string" ||
			typeof sharedToChildOrganizations !== "boolean" ||
			typeof text !== "string"
		)
			return errorResponse(context, "invalidRequest", 400);
		if (!isContentType(contentType))
			return errorResponse(context, "unsupportedContentType", 422);
		const { ids } = await visibleOrganizationIds(current, [
			"manageReferenceDocuments",
		]);
		const result = await ReferenceDocumentCreate(
			{
				referenceDocuments: deps.referenceDocuments,
				consultationAi: deps.ai,
				clock: deps.clock,
				newId: () => crypto.randomUUID(),
			},
			{
				tenantId: current.tenant.id,
				userId: current.user.id,
				name,
				previousReferenceDocumentId:
					typeof previousReferenceDocumentId === "string"
						? previousReferenceDocumentId
						: null,
				version: typeof version === "string" ? version : null,
				issuingDepartment:
					typeof issuingDepartment === "string" ? issuingDepartment : null,
				lastUpdatedAt: typeof lastUpdatedAt === "string" ? lastUpdatedAt : null,
				url: typeof url === "string" ? url : null,
				kind,
				organizationId,
				sharedToChildOrganizations,
				contentType,
				text,
				manageableOrganizationIds: ids,
			},
		);
		if (result.ok)
			return context.json(
				{ id: result.id, passageCount: result.passageCount },
				201,
			);
		const failure = {
			invalidRequest: [400, "invalidRequest"],
			payloadTooLarge: [413, "payloadTooLarge"],
			unsupportedContentType: [422, "unsupportedContentType"],
			emptyDocument: [422, "emptyDocument"],
			organizationNotFound: [404, "notFound"],
			nameConflict: [409, "nameConflict"],
			aiUnavailable: [503, "aiUnavailable"],
			aiDailyLimit: [503, "aiDailyLimit"],
		} as const;
		const [status, code] = failure[result.reason];
		return errorResponse(context, code, status);
	});

	app.get("/reference-documents/manageable-organizations", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageReferenceDocuments")))
			return errorResponse(context, "forbidden", 403);
		const { organizations, ids } = await visibleOrganizationIds(current, [
			"manageReferenceDocuments",
		]);
		return context.json({
			organizations: organizations
				.filter((organization) => ids.has(organization.id))
				.map((organization) => ({
					id: organization.id,
					name: organization.name,
				})),
		});
	});

	app.get("/reference-documents/:referenceDocumentId", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canRead(current)))
			return errorResponse(context, "forbidden", 403);
		const limit = parseIntegerParameter(context.req.query("limit"), {
			fallback: PAGE_LIMIT_DEFAULT,
			min: 1,
			max: PAGE_LIMIT_MAX,
		});
		const offset = parseIntegerParameter(context.req.query("offset"), {
			fallback: 0,
			min: 0,
			max: Number.MAX_SAFE_INTEGER,
		});
		if (limit === null || offset === null)
			return errorResponse(context, "invalidRequest", 400);
		const referenceDocumentId = context.req.param("referenceDocumentId");
		const document = await deps.referenceDocuments.findById(
			current.tenant.id,
			referenceDocumentId,
		);
		const passages =
			document === null
				? []
				: await deps.referenceDocuments.listPassages(document.id);
		const { organizations, ids } = await readableOrganizationIds(current);
		const result = ReferenceDocumentDetailQuery({
			document,
			passages,
			organizations,
			visibleOrganizationIds: ids,
			limit,
			offset,
		});
		if (result === null) return errorResponse(context, "notFound", 404);
		return context.json(result, 200);
	});

	return app;
}

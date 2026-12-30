import type {
	Consultation,
	ConsultationFailureCode,
	ConsultationStatus,
} from "../consultation/types";
import {
	canViewConsultation,
	type OrganizationViewScope,
} from "../consultation/consultationVisibility";

export type ConsultationListRow = {
	consultation: Consultation;
	assigneeName: string;
	organizationName: string;
	durationMs: number | null;
};

export type ConsultationListTab = "all" | "awaitingReview" | "confirmed";

export type ConsultationListItem = {
	id: string;
	title: string;
	scheduledAt: string;
	assignee: { id: string; name: string };
	organization: { id: string; name: string };
	durationMs: number | null;
	status: ConsultationStatus;
	failureCode: ConsultationFailureCode | null;
};

export type ConsultationListResult = {
	items: ConsultationListItem[];
	total: number;
	limit: number;
	offset: number;
	counts: { all: number; awaitingReview: number; confirmed: number };
};

export function consultationListItemOf(
	row: ConsultationListRow,
): ConsultationListItem {
	return {
		id: row.consultation.id,
		title: row.consultation.title,
		scheduledAt: row.consultation.scheduledAt,
		assignee: {
			id: row.consultation.assigneeUserId,
			name: row.assigneeName,
		},
		organization: {
			id: row.consultation.organizationId,
			name: row.organizationName,
		},
		durationMs: row.durationMs,
		status: row.consultation.status,
		failureCode: row.consultation.failureCode,
	};
}

export function isConsultationRetained(
	consultation: Consultation,
	nowIso: string,
): boolean {
	return (
		consultation.purgedAt === null &&
		Date.parse(consultation.retentionUntilAt) > Date.parse(nowIso)
	);
}

const matchesTab = (status: ConsultationStatus, tab: ConsultationListTab) =>
	tab === "all" ||
	(tab === "awaitingReview" && status === "awaitingReview") ||
	(tab === "confirmed" && status === "confirmed");

export function ConsultationList(input: {
	rows: ConsultationListRow[];
	viewer: { userId: string };
	scope: OrganizationViewScope;
	nowIso: string;
	tab: ConsultationListTab;
	query: string;
	limit: number;
	offset: number;
}): ConsultationListResult {
	const visible = input.rows
		.filter(
			(row) =>
				isConsultationRetained(row.consultation, input.nowIso) &&
				canViewConsultation(row.consultation, input.viewer, input.scope),
		)
		.sort(
			(left, right) =>
				Date.parse(right.consultation.scheduledAt) -
					Date.parse(left.consultation.scheduledAt) ||
				left.consultation.id.localeCompare(right.consultation.id),
		);
	const filtered = visible.filter(
		(row) =>
			matchesTab(row.consultation.status, input.tab) &&
			row.consultation.title.includes(input.query),
	);
	return {
		items: filtered
			.slice(input.offset, input.offset + input.limit)
			.map(consultationListItemOf),
		total: filtered.length,
		limit: input.limit,
		offset: input.offset,
		counts: {
			all: visible.length,
			awaitingReview: visible.filter(
				(row) => row.consultation.status === "awaitingReview",
			).length,
			confirmed: visible.filter(
				(row) => row.consultation.status === "confirmed",
			).length,
		},
	};
}

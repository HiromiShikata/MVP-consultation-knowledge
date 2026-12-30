import type { OrganizationViewScope } from "../consultation/consultationVisibility";
import {
	canViewConsultation,
	mergeOrganizationViewScopes,
} from "../consultation/consultationVisibility";
import {
	consultationListItemOf,
	isConsultationRetained,
	type ConsultationListItem,
	type ConsultationListRow,
} from "./consultationList";
import type { RecentQuestion } from "./consultationManagementPorts";

const TOKYO_OFFSET_MS = 9 * 60 * 60 * 1000;

export function tokyoDateOf(iso: string): string {
	return new Date(Date.parse(iso) + TOKYO_OFFSET_MS).toISOString().slice(0, 10);
}

export type ConsultationHomeResult = {
	canRecord: boolean;
	today?: { date: string; items: ConsultationListItem[] };
	awaitingReview?: ConsultationListItem[];
	recentQuestions?: RecentQuestion[];
};

const SUMMARY_LIMIT = 3;

export function ConsultationHome(input: {
	rows: ConsultationListRow[];
	viewer: { userId: string };
	recordScope: OrganizationViewScope | null;
	reviewScope: OrganizationViewScope | null;
	askQuestion: boolean;
	recentQuestions: RecentQuestion[];
	nowIso: string;
}): ConsultationHomeResult {
	const result: ConsultationHomeResult = {
		canRecord: input.recordScope !== null,
	};
	const scopes = [input.recordScope, input.reviewScope].filter(
		(scope): scope is OrganizationViewScope => scope !== null,
	);
	if (scopes.length > 0) {
		const scope = mergeOrganizationViewScopes(scopes);
		const today = tokyoDateOf(input.nowIso);
		const visible = input.rows
			.filter(
				(row) =>
					isConsultationRetained(row.consultation, input.nowIso) &&
					canViewConsultation(row.consultation, input.viewer, scope),
			)
			.sort(
				(left, right) =>
					Date.parse(left.consultation.scheduledAt) -
						Date.parse(right.consultation.scheduledAt) ||
					left.consultation.id.localeCompare(right.consultation.id),
			);
		result.today = {
			date: today,
			items: visible
				.filter((row) => tokyoDateOf(row.consultation.scheduledAt) === today)
				.map(consultationListItemOf),
		};
		result.awaitingReview = visible
			.filter((row) => row.consultation.status === "awaitingReview")
			.reverse()
			.slice(0, SUMMARY_LIMIT)
			.map(consultationListItemOf);
	}
	if (input.askQuestion)
		result.recentQuestions = input.recentQuestions.slice(0, SUMMARY_LIMIT);
	return result;
}

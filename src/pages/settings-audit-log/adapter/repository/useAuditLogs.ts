import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type { AuditLogItem } from "../../domain/auditLogAction";

export type AuditLogFilter = { from: string; to: string; userId: string };

type AuditLogPage = { items: AuditLogItem[]; nextCursor: string | null };

export type AuditLogState = {
	items: AuditLogItem[];
	nextCursor: string | null;
	loading: boolean;
	loadError: boolean;
	loadMore: () => void;
};

const queryOf = (filter: AuditLogFilter, cursor: string | null) => {
	const params = new URLSearchParams();
	if (filter.from !== "") params.set("from", filter.from);
	if (filter.to !== "") params.set("to", filter.to);
	if (filter.userId !== "") params.set("userId", filter.userId);
	if (cursor !== null) params.set("cursor", cursor);
	const query = params.toString();
	return query === "" ? "" : `?${query}`;
};

export function useAuditLogs(filter: AuditLogFilter): AuditLogState {
	const [items, setItems] = useState<AuditLogItem[]>([]);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState(false);
	const requestVersion = useRef(0);
	const { from, to, userId } = filter;
	useEffect(() => {
		const version = requestVersion.current + 1;
		requestVersion.current = version;
		setItems([]);
		setNextCursor(null);
		setLoading(true);
		setLoadError(false);
		apiRequest<AuditLogPage>(
			`/tenant/audit-logs${queryOf({ from, to, userId }, null)}`,
		)
			.then((page) => {
				if (requestVersion.current === version) {
					setItems(page.items);
					setNextCursor(page.nextCursor);
				}
			})
			.catch(() => {
				if (requestVersion.current === version) setLoadError(true);
			})
			.finally(() => {
				if (requestVersion.current === version) setLoading(false);
			});
	}, [from, to, userId]);
	const loadMore = useCallback(() => {
		if (nextCursor === null || loading) return;
		const version = requestVersion.current;
		setLoading(true);
		setLoadError(false);
		apiRequest<AuditLogPage>(
			`/tenant/audit-logs${queryOf({ from, to, userId }, nextCursor)}`,
		)
			.then((page) => {
				if (requestVersion.current === version) {
					setItems((current) => [...current, ...page.items]);
					setNextCursor(page.nextCursor);
				}
			})
			.catch(() => {
				if (requestVersion.current === version) setLoadError(true);
			})
			.finally(() => {
				if (requestVersion.current === version) setLoading(false);
			});
	}, [from, to, userId, nextCursor, loading]);
	return {
		items,
		nextCursor,
		loading,
		loadError,
		loadMore,
	};
}

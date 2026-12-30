import { useCallback, useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";
import type { UserInput, UserSummary } from "../../domain/user";

export type CsvLineError = { line: number; message: string };

export type UserCsvResult = {
	createdCount: number;
	updatedCount: number;
	invitationPaths: Array<{ email: string; invitationPath: string }>;
};

export function useUsers() {
	const [users, setUsers] = useState<UserSummary[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	const reload = useCallback(() => {
		apiRequest<{ users: UserSummary[] }>("/users")
			.then((result) => {
				setUsers(result.users);
				setLoadError(false);
			})
			.catch(() => setLoadError(true));
	}, []);
	useEffect(reload, [reload]);
	return { users, loadError, reload };
}

export function useUser(userId: string) {
	const [user, setUser] = useState<UserSummary | null>(null);
	const [loadError, setLoadError] = useState(false);
	const reload = useCallback(() => {
		apiRequest<UserSummary>(`/users/${encodeURIComponent(userId)}`)
			.then((result) => {
				setUser(result);
				setLoadError(false);
			})
			.catch(() => setLoadError(true));
	}, [userId]);
	useEffect(reload, [reload]);
	return { user, loadError, reload };
}

export const createUser = (input: UserInput) =>
	apiRequest<{ invitationPath: string }>("/users", {
		method: "POST",
		body: JSON.stringify(input),
	});

export const updateUser = (userId: string, input: Omit<UserInput, "roleIds">) =>
	apiRequest<void>(`/users/${encodeURIComponent(userId)}`, {
		method: "PUT",
		body: JSON.stringify(input),
	});

export const updateUserStatus = (
	userId: string,
	status: "active" | "suspended",
) =>
	apiRequest<void>(`/users/${encodeURIComponent(userId)}/status`, {
		method: "PUT",
		body: JSON.stringify({ status }),
	});

export const updateUserGrants = (userId: string, roleIds: string[]) =>
	apiRequest<void>(`/users/${encodeURIComponent(userId)}/grants`, {
		method: "PUT",
		body: JSON.stringify({ roleIds }),
	});

export const importUserCsv = (csvText: string) =>
	apiRequest<UserCsvResult>("/users/csv", {
		method: "POST",
		body: JSON.stringify({ csvText }),
	});

export function csvLineErrorsOf(failure: unknown): CsvLineError[] | null {
	if (!(failure instanceof ApiError) || failure.code !== "invalidCsv")
		return null;
	const body = failure.body;
	if (typeof body !== "object" || body === null || !("error" in body))
		return null;
	const { error } = body;
	if (typeof error !== "object" || error === null || !("errors" in error))
		return null;
	return Array.isArray(error.errors) ? (error.errors as CsvLineError[]) : null;
}

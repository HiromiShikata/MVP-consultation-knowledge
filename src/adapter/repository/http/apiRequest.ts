import { notifyContractNotActive } from "./contractNotActive";

export class ApiError extends Error {
	constructor(
		readonly status: number,
		readonly code: string | null,
		readonly body: unknown = null,
	) {
		super(String(status));
		this.name = "ApiError";
	}
}

export const errorCodeOf = (body: unknown): string | null => {
	if (typeof body !== "object" || body === null || !("error" in body))
		return null;
	const { error } = body;
	if (typeof error !== "object" || error === null || !("code" in error))
		return null;
	return typeof error.code === "string" ? error.code : null;
};

export async function apiRequest<T>(
	path: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(`/api${path}`, {
		...init,
		credentials: "same-origin",
		headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
	});
	if (response.status === 204) return undefined as T;
	const body: unknown = await response.json().catch(() => null);
	if (!response.ok) {
		const code = errorCodeOf(body);
		if (response.status === 403 && code === "contractNotActive")
			notifyContractNotActive();
		throw new ApiError(response.status, code, body);
	}
	return body as T;
}

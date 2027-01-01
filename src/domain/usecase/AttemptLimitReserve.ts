import type { Clock } from "./adapter-interface/repository";
import type { AttemptLimitRepository } from "./adapter-interface/repository/AttemptLimitRepository";

export type AttemptLimitPolicy = {
	scope: string;
	limit: number;
	windowMs: number;
};

export const LOGIN_ATTEMPT_POLICY: AttemptLimitPolicy = {
	scope: "login",
	limit: 5,
	windowMs: 15 * 60 * 1000,
};

export const MAIL_SEND_POLICY: AttemptLimitPolicy = {
	scope: "mail",
	limit: 10,
	windowMs: 60 * 60 * 1000,
};

export type AttemptLimitDeps = {
	repository: AttemptLimitRepository;
	clock: Clock;
	hashCode: (value: string) => Promise<string>;
};

export type AttemptLimitDecision =
	{ ok: true } | { ok: false; retryAfterSeconds: number; retryAtIso: string };

const keyHashOf = (
	deps: AttemptLimitDeps,
	policy: AttemptLimitPolicy,
	keyParts: string[],
) => deps.hashCode([policy.scope, ...keyParts].join("\n"));

export async function AttemptLimitReserve(
	deps: AttemptLimitDeps,
	policy: AttemptLimitPolicy,
	keyParts: string[],
): Promise<AttemptLimitDecision> {
	const nowIso = deps.clock.nowIso();
	const reservation = await deps.repository.reserve({
		scope: policy.scope,
		keyHash: await keyHashOf(deps, policy, keyParts),
		nowIso,
		windowMs: policy.windowMs,
		limit: policy.limit,
	});
	if (reservation.allowed) return { ok: true };
	const windowEndMs = Date.parse(reservation.windowStartIso) + policy.windowMs;
	const retryAfterSeconds = Math.max(
		1,
		Math.ceil((windowEndMs - Date.parse(nowIso)) / 1000),
	);
	return {
		ok: false,
		retryAfterSeconds,
		retryAtIso: new Date(
			Date.parse(nowIso) + retryAfterSeconds * 1000,
		).toISOString(),
	};
}

export async function AttemptLimitClear(
	deps: AttemptLimitDeps,
	policy: AttemptLimitPolicy,
	keyParts: string[],
): Promise<void> {
	await deps.repository.clear({
		scope: policy.scope,
		keyHash: await keyHashOf(deps, policy, keyParts),
	});
}

export async function AttemptLimitPurge(deps: {
	repository: AttemptLimitRepository;
	clock: Clock;
}): Promise<void> {
	const longestWindowMs = Math.max(
		LOGIN_ATTEMPT_POLICY.windowMs,
		MAIL_SEND_POLICY.windowMs,
	);
	await deps.repository.deleteWindowsStartedBefore(
		new Date(Date.parse(deps.clock.nowIso()) - longestWindowMs).toISOString(),
	);
}

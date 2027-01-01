import type { Context } from "hono";
import type { AttemptLimitDecision } from "../../../domain/usecase/AttemptLimitReserve";

export function clientIpOf(context: Context): string {
	return context.req.header("cf-connecting-ip") ?? "unknown";
}

export function attemptLimitResponse(
	context: Context,
	decision: Extract<AttemptLimitDecision, { ok: false }>,
) {
	context.header("Retry-After", String(decision.retryAfterSeconds));
	return context.json(
		{ error: { code: "rateLimited" }, retryAt: decision.retryAtIso },
		429,
	);
}

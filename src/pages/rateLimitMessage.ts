/** Used when the body has no retry time, such as the one-minute resend rule. */
const FALLBACK_TEXT =
	"短い時間に操作が多すぎます。約1分ほど時間をおいてから、もう一度お試しください";

const MILLISECONDS_PER_MINUTE = 60 * 1000;

/** True when an HTTP 429 body carries a retry time in `retryAt`. */
export function hasRetryAt(body: unknown): boolean {
	return (
		typeof body === "object" &&
		body !== null &&
		"retryAt" in body &&
		typeof body.retryAt === "string" &&
		Number.isFinite(Date.parse(body.retryAt))
	);
}

/** Japanese guidance for an HTTP 429 body that carries the retry time in `retryAt`. */
export function rateLimitedMessageOf(
	body: unknown,
	nowMs: number = Date.now(),
): string {
	const retryAt =
		typeof body === "object" && body !== null && "retryAt" in body
			? body.retryAt
			: null;
	const retryAtMs = typeof retryAt === "string" ? Date.parse(retryAt) : NaN;
	if (!Number.isFinite(retryAtMs)) return FALLBACK_TEXT;
	const minutes = Math.max(
		1,
		Math.ceil((retryAtMs - nowMs) / MILLISECONDS_PER_MINUTE),
	);
	return `短い時間に操作が多すぎます。約${minutes}分後（${new Date(retryAtMs).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo" })}）以降に、もう一度お試しください`;
}

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuditLogs } from "./useAuditLogs";

const item = (id: string) => ({
	id,
	userId: "user-1",
	action: "login",
	targetType: "user",
	targetId: null,
	occurredAtIso: "2026-12-29T00:00:00.000Z",
	clientIp: "127.0.0.1",
});

afterEach(() => vi.unstubAllGlobals());

describe("useAuditLogs", () => {
	it("starts a filtered list at its first page and ignores the older filter response", async () => {
		const requests: { url: string; resolve: (response: Response) => void }[] =
			[];
		vi.stubGlobal(
			"fetch",
			vi.fn(
				(url: string) =>
					new Promise<Response>((resolve) => requests.push({ url, resolve })),
			),
		);
		const { result, rerender } = renderHook(
			({ userId }) => useAuditLogs({ from: "", to: "", userId }),
			{ initialProps: { userId: "" } },
		);
		await waitFor(() => expect(requests).toHaveLength(1));
		await act(async () => {
			requests[0].resolve(
				Response.json({ items: [item("first")], nextCursor: "older" }),
			);
		});
		await waitFor(() => expect(result.current.nextCursor).toBe("older"));
		await act(async () => result.current.loadMore());
		await waitFor(() => expect(requests).toHaveLength(2));
		rerender({ userId: "user-2" });
		await waitFor(() => expect(requests).toHaveLength(3));
		expect(requests[2].url).toContain("userId=user-2");
		expect(requests[2].url).not.toContain("cursor=");
		await act(async () => {
			requests[2].resolve(
				Response.json({ items: [item("filtered")], nextCursor: null }),
			);
		});
		await waitFor(() =>
			expect(result.current.items.map(({ id }) => id)).toEqual(["filtered"]),
		);
		await act(async () => {
			requests[1].resolve(
				Response.json({ items: [item("stale")], nextCursor: null }),
			);
		});
		expect(result.current.items.map(({ id }) => id)).toEqual(["filtered"]);
	});
});

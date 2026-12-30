import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReferenceDocumentPreviousVersions } from "./useReferenceDocumentPreviousVersions";

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock("../../../../adapter/repository/http/apiRequest", () => ({
	apiRequest,
}));

afterEach(() => apiRequest.mockReset());

const item = (index: number) => ({
	id: `document-${index}`,
	name: `Document ${index}`,
	organization: { id: `organization-${index}`, name: "Organization" },
});

describe("useReferenceDocumentPreviousVersions", () => {
	it("loads every page of 100 and returns document identifiers, names, and organizations", async () => {
		const firstPage = Array.from({ length: 100 }, (_, index) => item(index));
		apiRequest
			.mockResolvedValueOnce({
				items: firstPage,
				total: 101,
				offset: 0,
				limit: 100,
			})
			.mockResolvedValueOnce({
				items: [item(100)],
				total: 101,
				offset: 100,
				limit: 100,
			});
		const { result } = renderHook(() =>
			useReferenceDocumentPreviousVersions(true),
		);
		expect(result.current.status).toBe("loading");
		await waitFor(() => expect(result.current.status).toBe("ready"));
		expect(result.current).toEqual({
			status: "ready",
			documents: [...firstPage, item(100)].map(
				({ id, name, organization }) => ({
					id,
					name,
					organizationId: organization.id,
				}),
			),
		});
		expect(apiRequest).toHaveBeenCalledTimes(2);
		const queries = apiRequest.mock.calls.map(
			([path]) => new URL(path, "https://example.test"),
		);
		expect(queries.map((url) => url.pathname)).toEqual([
			"/reference-documents",
			"/reference-documents",
		]);
		expect(queries.map((url) => url.searchParams.get("limit"))).toEqual([
			"100",
			"100",
		]);
		expect(queries.map((url) => url.searchParams.get("offset"))).toEqual([
			"0",
			"100",
		]);
	});

	it("exposes failure when a page cannot be loaded", async () => {
		apiRequest.mockRejectedValueOnce(new Error("unavailable"));
		const { result } = renderHook(() =>
			useReferenceDocumentPreviousVersions(true),
		);
		await waitFor(() => expect(result.current.status).toBe("failed"));
	});

	it("does not request documents when disabled", () => {
		renderHook(() => useReferenceDocumentPreviousVersions(false));
		expect(apiRequest).not.toHaveBeenCalled();
	});
});

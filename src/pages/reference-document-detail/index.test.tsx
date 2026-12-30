import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.fn();
vi.mock("../../adapter/repository/http/apiRequest", async () => {
	const actual = await vi.importActual<
		typeof import("../../adapter/repository/http/apiRequest")
	>("../../adapter/repository/http/apiRequest");
	return { ...actual, apiRequest: (...args: unknown[]) => apiRequest(...args) };
});

import { ApiError } from "../../adapter/repository/http/apiRequest";
import ReferenceDocumentDetailPage from "./index";

const response = {
	id: "rd-1",
	name: "勤怠クラウド料金案内",
	kind: "estimate",
	organization: { id: "org-head", name: "本社" },
	sharedToChildOrganizations: true,
	status: "valid",
	contentType: "text/plain",
	passages: {
		items: [{ id: "p-2", sequence: 2, text: "二つ目の架空の段落です。" }],
		total: 2,
		limit: 20,
		offset: 1,
	},
};

const baseProps = {
	tenantSlug: "sample-kintai",
	referenceDocumentId: "rd-1",
	passage: 2,
	offset: null,
};

afterEach(() => {
	apiRequest.mockReset();
});

describe("ReferenceDocumentDetailPage", () => {
	it("opens the window that holds the cited passage and marks it", async () => {
		apiRequest.mockResolvedValue(response);
		const { container } = render(
			<ReferenceDocumentDetailPage
				{...baseProps}
				permissions={["askQuestion"]}
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("二つ目の架空の段落です。")).toBeInTheDocument(),
		);
		expect(apiRequest).toHaveBeenCalledWith(
			"/reference-documents/rd-1?offset=0&limit=20",
		);
		expect(container.querySelector('[aria-current="true"]')?.id).toBe(
			"passage-2",
		);
	});

	it.each([
		{
			name: "a user without any read permission sees no document and sends no request",
			permissions: ["manageUsersAndOrganizations"],
			message: "この画面を見る権限がありません",
			requests: 0,
		},
		{
			name: "a document hidden from the user is shown as not found",
			permissions: ["recordConsultation"],
			failure: new ApiError(404, "notFound"),
			message: "資料が見つかりません",
			requests: 1,
		},
		{
			name: "a failed read shows a failure, not the document",
			permissions: ["recordConsultation"],
			failure: new ApiError(500, null),
			message: "資料を読み込めませんでした",
			requests: 1,
		},
	])("$name", async ({ permissions, failure, message, requests }) => {
		if (failure !== undefined) apiRequest.mockRejectedValue(failure);
		render(
			<ReferenceDocumentDetailPage {...baseProps} permissions={permissions} />,
		);
		await waitFor(() => expect(screen.getByText(message)).toBeInTheDocument());
		expect(apiRequest).toHaveBeenCalledTimes(requests);
		expect(screen.queryByText("二つ目の架空の段落です。")).toBeNull();
	});
});

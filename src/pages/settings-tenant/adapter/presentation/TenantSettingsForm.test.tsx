import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TenantSettingsForm from "./TenantSettingsForm";

afterEach(cleanup);

describe("TenantSettingsForm", () => {
	it.each([0, 5])(
		"displays and saves the minimum experience years as %i",
		(value) => {
			const onSubmit = vi.fn();
			const initial = {
				companyName: "業務支援",
				industry: "サービス",
				retentionDays: 1095,
				minimumExperienceYears: 3,
			};
			render(
				<TenantSettingsForm
					initial={initial}
					busy={false}
					errorMessage={null}
					onSubmit={onSubmit}
				/>,
			);
			const input = screen.getByLabelText(
				"信頼度の判定に使用する経験年数",
			) as HTMLInputElement;
			expect(
				screen.queryByLabelText("信頼の目安に使う経験年数"),
			).not.toBeInTheDocument();
			expect(input.value).toBe("3");
			fireEvent.change(input, { target: { value: String(value) } });
			fireEvent.click(screen.getByRole("button", { name: "変更を保存" }));
			expect(onSubmit).toHaveBeenCalledWith({
				...initial,
				minimumExperienceYears: value,
			});
		},
	);
});

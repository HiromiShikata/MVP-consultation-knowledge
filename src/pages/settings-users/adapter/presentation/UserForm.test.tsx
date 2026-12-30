import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import UserForm from "./UserForm";

afterEach(cleanup);

describe("UserForm", () => {
	it("sends the typed basic information and the ticked roles", () => {
		const onSubmit = vi.fn();
		render(
			<UserForm
				initial={null}
				organizations={[{ id: "o1", name: "本社" }]}
				roles={[
					{ id: "r1", name: "相談担当" },
					{ id: "r2", name: "確認担当" },
				]}
				busy={false}
				errorMessage={null}
				submitLabel="招待を発行"
				emailEditable
				onSubmit={onSubmit}
			/>,
		);
		fireEvent.change(screen.getByLabelText("氏名"), {
			target: { value: "山田 花子" },
		});
		fireEvent.change(screen.getByLabelText("メールアドレス"), {
			target: { value: "hanako@example.com" },
		});
		fireEvent.click(screen.getByLabelText("確認担当"));
		fireEvent.click(screen.getByRole("button", { name: "招待を発行" }));
		expect(onSubmit).toHaveBeenCalledWith({
			name: "山田 花子",
			email: "hanako@example.com",
			organizationId: "o1",
			roleIds: ["r2"],
			position: null,
			experienceStartYear: null,
		});
	});
});

it("edits and submits position and experience start year", () => {
	const onSubmit = vi.fn();
	const initial = {
		name: "山田 花子",
		email: "hanako@example.com",
		organizationId: "o1",
		roleIds: [],
		position: "主任",
		experienceStartYear: 2020,
	};
	render(
		<UserForm
			initial={initial}
			organizations={[{ id: "o1", name: "本社" }]}
			roles={[]}
			busy={false}
			errorMessage={null}
			submitLabel="保存"
			emailEditable
			onSubmit={onSubmit}
		/>,
	);
	expect(screen.getByLabelText("役職")).toHaveValue("主任");
	expect(screen.getByLabelText("経験開始年")).toHaveValue(2020);
	fireEvent.change(screen.getByLabelText("役職"), {
		target: { value: "課長" },
	});
	fireEvent.change(screen.getByLabelText("経験開始年"), {
		target: { value: "2018" },
	});
	fireEvent.click(screen.getByRole("button", { name: "保存" }));
	expect(onSubmit).toHaveBeenCalledWith({
		...initial,
		position: "課長",
		experienceStartYear: 2018,
	});
});

it("submits cleared optional profile fields as null", () => {
	const onSubmit = vi.fn();
	const initial = {
		name: "山田 花子",
		email: "hanako@example.com",
		organizationId: "o1",
		roleIds: [],
		position: "主任",
		experienceStartYear: 2020,
	};
	render(
		<UserForm
			initial={initial}
			organizations={[{ id: "o1", name: "本社" }]}
			roles={[]}
			busy={false}
			errorMessage={null}
			submitLabel="保存"
			emailEditable
			onSubmit={onSubmit}
		/>,
	);
	fireEvent.change(screen.getByLabelText("役職"), { target: { value: "" } });
	fireEvent.change(screen.getByLabelText("経験開始年"), {
		target: { value: "" },
	});
	fireEvent.click(screen.getByRole("button", { name: "保存" }));
	expect(onSubmit).toHaveBeenCalledWith({
		...initial,
		position: null,
		experienceStartYear: null,
	});
});

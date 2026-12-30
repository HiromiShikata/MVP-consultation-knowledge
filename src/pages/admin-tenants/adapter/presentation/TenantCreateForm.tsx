import { useState } from "react";
import { Alert, Button, Input, Label } from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import type { TenantCreateInput } from "../repository/useAdminTenants";

export type TenantCreateFormProps = {
	busy: boolean;
	errorMessage: string | null;
	onSubmit: (input: TenantCreateInput) => void;
};

export default function TenantCreateForm({
	busy,
	errorMessage,
	onSubmit,
}: TenantCreateFormProps) {
	const [values, setValues] = useState<TenantCreateInput>({
		slug: "",
		companyName: "",
		industry: "",
		ownerName: "",
		ownerEmail: "",
	});
	const field = (
		key: keyof TenantCreateInput,
		label: string,
		type = "text",
	) => (
		<>
			<Label htmlFor={`tenant-${key}`}>{label}</Label>
			<Input
				id={`tenant-${key}`}
				type={type}
				required={key !== "industry"}
				value={values[key]}
				onChange={(event) =>
					setValues({ ...values, [key]: event.target.value })
				}
			/>
		</>
	);
	return (
		<form
			className="form-stack"
			aria-label="テナントの登録"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit(values);
			}}
		>
			{field("slug", "URL 名")}
			{field("companyName", "会社名")}
			{field("industry", "業種")}
			{field("ownerName", "オーナーの氏名")}
			{field("ownerEmail", "オーナーのメールアドレス", "email")}
			{errorMessage && <Alert>{errorMessage}</Alert>}
			<Button type="submit" disabled={busy}>
				テナントを登録
			</Button>
		</form>
	);
}

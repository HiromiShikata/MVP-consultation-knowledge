import { useState } from "react";
import {
	Alert,
	Button,
	Input,
	Label,
	LabelValueList,
	SectionCard,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import type { AccountUpdate } from "../repository/useAccount";

export type AccountFormProps = {
	name: string;
	email: string;
	tenantName: string;
	organizationName: string;
	errorMessage: string | null;
	busy: boolean;
	onSubmit: (update: AccountUpdate) => void;
};

export default function AccountForm({
	name,
	email,
	tenantName,
	organizationName,
	errorMessage,
	busy,
	onSubmit,
}: AccountFormProps) {
	const [nameValue, setNameValue] = useState(name);
	const [emailValue, setEmailValue] = useState(email);
	const [currentPassword, setCurrentPassword] = useState("");
	const [password, setPassword] = useState("");
	return (
		<SectionCard title="自分のアカウント">
			<LabelValueList
				items={[
					{ label: "会社", value: tenantName },
					{ label: "所属組織", value: organizationName },
				]}
			/>
			<form
				className="form-stack"
				aria-label="アカウント"
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit({
						name: nameValue,
						email: emailValue,
						...(password === "" ? {} : { currentPassword, password }),
					});
				}}
			>
				<Label htmlFor="account-name">名前</Label>
				<Input
					id="account-name"
					value={nameValue}
					onChange={(event) => setNameValue(event.target.value)}
					required
				/>
				<Label htmlFor="account-email">メール</Label>
				<Input
					id="account-email"
					type="email"
					value={emailValue}
					onChange={(event) => setEmailValue(event.target.value)}
					required
				/>
				<Label htmlFor="account-current-password">現在のパスワード</Label>
				<Input
					id="account-current-password"
					type="password"
					autoComplete="current-password"
					value={currentPassword}
					onChange={(event) => setCurrentPassword(event.target.value)}
				/>
				<Label htmlFor="account-new-password">
					新しいパスワード（8 文字以上）
				</Label>
				<Input
					id="account-new-password"
					type="password"
					autoComplete="new-password"
					minLength={8}
					value={password}
					onChange={(event) => setPassword(event.target.value)}
				/>
				{errorMessage && <Alert>{errorMessage}</Alert>}
				<Button type="submit" disabled={busy}>
					保存
				</Button>
			</form>
		</SectionCard>
	);
}

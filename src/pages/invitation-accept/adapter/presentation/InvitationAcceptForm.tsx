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
import type { Invitation } from "../repository/useInvitation";

export type InvitationAcceptFormProps = {
	invitation: Invitation;
	errorMessage: string | null;
	busy: boolean;
	onSubmit: (password: string) => void;
};

export default function InvitationAcceptForm({
	invitation,
	errorMessage,
	busy,
	onSubmit,
}: InvitationAcceptFormProps) {
	const [password, setPassword] = useState("");
	return (
		<SectionCard title="招待を受け入れる">
			<LabelValueList
				items={[
					{ label: "会社", value: invitation.tenantName },
					{ label: "名前", value: invitation.name },
					{ label: "メール", value: invitation.email },
				]}
			/>
			<form
				className="form-stack"
				aria-label="招待の受け入れ"
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit(password);
				}}
			>
				<Label htmlFor="invitation-password">パスワード（8 文字以上）</Label>
				<Input
					id="invitation-password"
					type="password"
					autoComplete="new-password"
					minLength={8}
					required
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

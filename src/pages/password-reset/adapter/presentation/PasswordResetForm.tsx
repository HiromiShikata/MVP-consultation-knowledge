import { useState } from "react";
import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import {
	passwordResetConfirmError,
	type PasswordResetConfirmError,
} from "../../domain/passwordResetConfirmValidation";

export type PasswordResetFormProps = {
	requestErrorMessage?: string | null;
	requestSent?: boolean;
	errorMessage: string | null;
	completed: boolean;
	/** Filled from the reset link in the mail, so the user only types the new password. */
	initialEmail?: string;
	initialCode?: string;
	onRequestCode: (email: string) => void;
	onConfirm: (value: {
		email: string;
		code: string;
		newPassword: string;
	}) => void;
};

const confirmErrorText: Record<PasswordResetConfirmError, string> = {
	passwordTooShort: "8文字以上で入力してください",
	passwordMismatch: "新しいパスワードが一致しません",
};

export default function PasswordResetForm({
	requestErrorMessage = null,
	requestSent = false,
	errorMessage,
	completed,
	initialEmail = "",
	initialCode = "",
	onRequestCode,
	onConfirm,
}: PasswordResetFormProps) {
	const [email, setEmail] = useState(initialEmail);
	const [code, setCode] = useState(initialCode);
	const [newPassword, setNewPassword] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [validationError, setValidationError] =
		useState<PasswordResetConfirmError | null>(null);

	if (completed)
		return (
			<SectionCard title="パスワードの再設定">
				<div className="form-stack">
					<p>パスワードを更新しました</p>
					<a href="/login">ログインへ</a>
				</div>
			</SectionCard>
		);

	return (
		<SectionCard title="パスワードの再設定">
			<div className="form-stack">
				<Label htmlFor="password-reset-email">メールアドレス</Label>
				<Input
					id="password-reset-email"
					name="email"
					type="email"
					autoComplete="email"
					placeholder="name@example.com"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
				/>
				{requestErrorMessage && <Alert>{requestErrorMessage}</Alert>}
				<Button
					type="button"
					variant="secondary"
					onClick={() => onRequestCode(email)}
				>
					再設定メールを送信
				</Button>
				{requestSent && (
					<p>
						入力したメールアドレスに確認コードを送信しました。届かない場合は、メールアドレスを確認してください。
					</p>
				)}
				<hr className="form-rule" />
				<form
					className="form-stack"
					onSubmit={(event) => {
						event.preventDefault();
						const error = passwordResetConfirmError({
							newPassword,
							confirmation,
						});
						setValidationError(error);
						if (error !== null) return;
						onConfirm({ email, code, newPassword });
					}}
				>
					<Label htmlFor="password-reset-code">確認コード</Label>
					<Input
						id="password-reset-code"
						name="code"
						inputMode="numeric"
						autoComplete="one-time-code"
						value={code}
						onChange={(event) => setCode(event.target.value)}
					/>
					{errorMessage && <Alert>{errorMessage}</Alert>}
					<Label htmlFor="password-reset-new-password">新しいパスワード</Label>
					<Input
						id="password-reset-new-password"
						name="newPassword"
						type="password"
						autoComplete="new-password"
						placeholder="8文字以上"
						value={newPassword}
						onChange={(event) => setNewPassword(event.target.value)}
					/>
					<Label htmlFor="password-reset-confirmation">
						新しいパスワード（確認）
					</Label>
					<Input
						id="password-reset-confirmation"
						name="confirmation"
						type="password"
						autoComplete="new-password"
						placeholder="もう一度入力"
						value={confirmation}
						onChange={(event) => setConfirmation(event.target.value)}
					/>
					{validationError !== null && (
						<Alert>{confirmErrorText[validationError]}</Alert>
					)}
					<Button type="submit">パスワードを更新</Button>
				</form>
			</div>
		</SectionCard>
	);
}

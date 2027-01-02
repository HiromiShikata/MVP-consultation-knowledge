import { useState } from "react";
import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";

export type LoginFormValue = { email: string; password: string };

export type LoginFormProps = {
	onSubmit: (value: LoginFormValue) => void;
	errorMessage: string | null;
	busy: boolean;
	passwordResetEnabled?: boolean;
	paidSignUpEnabled?: boolean;
	onSsoStart?: (tenantSlug: string) => void;
};

export default function LoginForm({
	onSubmit,
	errorMessage,
	busy,
	passwordResetEnabled = false,
	paidSignUpEnabled = false,
	onSsoStart,
}: LoginFormProps) {
	const [tenantSlug, setTenantSlug] = useState("");
	return (
		<SectionCard title="ログイン">
			<h3>メールアドレスとパスワード</h3>
			<form
				className="form-stack"
				aria-label="ログイン"
				onSubmit={(event) => {
					event.preventDefault();
					const form = new FormData(event.currentTarget);
					onSubmit({
						email: String(form.get("email") ?? ""),
						password: String(form.get("password") ?? ""),
					});
				}}
			>
				<Label htmlFor="login-email">メールアドレス</Label>
				<Input
					id="login-email"
					name="email"
					type="email"
					autoComplete="email"
					required
				/>
				<Label htmlFor="login-password">パスワード</Label>
				<Input
					id="login-password"
					name="password"
					type="password"
					autoComplete="current-password"
					required
				/>
				{errorMessage && <Alert>{errorMessage}</Alert>}
				<Button type="submit" disabled={busy}>
					ログイン
				</Button>
				{passwordResetEnabled && (
					<a href="/password-reset">パスワードを忘れた方</a>
				)}
			</form>
			{paidSignUpEnabled && (
				<>
					<hr className="form-rule" />
					<h3>はじめての方</h3>
					<a href="/pricing">新しく申し込む</a>
				</>
			)}
			{paidSignUpEnabled && onSsoStart && (
				<>
					<hr className="form-rule" />
					<h3>SSO でログイン</h3>
					<form
						className="form-stack"
						aria-label="SSO でログイン"
						onSubmit={(event) => {
							event.preventDefault();
							onSsoStart(tenantSlug.trim());
						}}
					>
						<Label htmlFor="login-sso-tenant">会社の ID</Label>
						<Input
							id="login-sso-tenant"
							name="tenant"
							value={tenantSlug}
							onChange={(event) => setTenantSlug(event.target.value)}
							required
						/>
						<Button type="submit" variant="secondary">
							SSO でログイン
						</Button>
					</form>
				</>
			)}
		</SectionCard>
	);
}

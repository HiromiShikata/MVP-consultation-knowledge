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
};

export default function LoginForm({
	onSubmit,
	errorMessage,
	busy,
}: LoginFormProps) {
	return (
		<SectionCard title="ログイン">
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
			</form>
		</SectionCard>
	);
}

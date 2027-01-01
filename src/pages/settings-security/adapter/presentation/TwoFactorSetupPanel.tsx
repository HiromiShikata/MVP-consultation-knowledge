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

export type TwoFactorSetupPanelProps = {
	qrCodeDataUrl: string | null;
	secret: string | null;
	errorMessage: string | null;
	onEnable: (code: string) => void;
};

export default function TwoFactorSetupPanel({
	qrCodeDataUrl,
	secret,
	errorMessage,
	onEnable,
}: TwoFactorSetupPanelProps) {
	const [code, setCode] = useState("");
	const [validationError, setValidationError] = useState<string | null>(null);
	return (
		<SectionCard title="認証アプリ（TOTP）">
			<div className="form-stack">
				{qrCodeDataUrl && (
					<img
						src={qrCodeDataUrl}
						alt="認証アプリで読み取る QR コード"
						width={192}
						height={192}
					/>
				)}
				{secret && (
					<LabelValueList
						items={[{ label: "鍵", value: <code>{secret}</code> }]}
					/>
				)}
				<form
					className="form-stack"
					onSubmit={(event) => {
						event.preventDefault();
						if (!/^\d{6}$/.test(code)) {
							setValidationError("6桁のコードを入力してください");
							return;
						}
						setValidationError(null);
						onEnable(code);
					}}
				>
					<Label htmlFor="two-factor-setup-code">認証コード</Label>
					<Input
						id="two-factor-setup-code"
						name="code"
						inputMode="numeric"
						autoComplete="one-time-code"
						maxLength={6}
						placeholder="6桁のコード"
						value={code}
						onChange={(event) => setCode(event.target.value)}
					/>
					{validationError && <Alert>{validationError}</Alert>}
					{errorMessage && <Alert>{errorMessage}</Alert>}
					<Button type="submit">有効にする</Button>
				</form>
			</div>
		</SectionCard>
	);
}

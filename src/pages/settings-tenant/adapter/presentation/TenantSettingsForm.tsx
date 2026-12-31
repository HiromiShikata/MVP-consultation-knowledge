import { useState } from "react";
import {
	Alert,
	Button,
	Card,
	Input,
	Label,
	Select,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import { RETENTION_OPTIONS } from "../../domain/retentionOptions";
import type { TenantSettings } from "../repository/useTenantSettings";

export type TenantSettingsFormProps = {
	initial: TenantSettings;
	busy: boolean;
	errorMessage: string | null;
	onSubmit: (next: TenantSettings) => void;
};

export default function TenantSettingsForm({
	initial,
	busy,
	errorMessage,
	onSubmit,
}: TenantSettingsFormProps) {
	const [companyName, setCompanyName] = useState(initial.companyName);
	const [industry, setIndustry] = useState(initial.industry);
	const [retentionDays, setRetentionDays] = useState(initial.retentionDays);
	const [minimumExperienceYears, setMinimumExperienceYears] = useState(
		String(initial.minimumExperienceYears),
	);
	return (
		<Card>
			<form
				className="form-stack"
				aria-label="テナント設定"
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit({
						companyName,
						industry,
						retentionDays,
						minimumExperienceYears: Number(minimumExperienceYears),
					});
				}}
			>
				<Label htmlFor="tenant-company-name">テナント名</Label>
				<Input
					id="tenant-company-name"
					required
					value={companyName}
					onChange={(event) => setCompanyName(event.target.value)}
				/>
				<Label htmlFor="tenant-industry">業種</Label>
				<Input
					id="tenant-industry"
					value={industry}
					onChange={(event) => setIndustry(event.target.value)}
				/>
				<Label htmlFor="tenant-retention">保存期間</Label>
				<Select
					id="tenant-retention"
					value={retentionDays}
					onChange={(event) => setRetentionDays(Number(event.target.value))}
				>
					{RETENTION_OPTIONS.map((option) => (
						<option key={option.days} value={option.days}>
							{option.label}
						</option>
					))}
				</Select>
				<Label htmlFor="tenant-minimum-experience">
					信頼度の判定に使用する経験年数
				</Label>
				<Input
					id="tenant-minimum-experience"
					type="number"
					min="0"
					step="1"
					required
					value={minimumExperienceYears}
					onChange={(event) => setMinimumExperienceYears(event.target.value)}
				/>
				{errorMessage && <Alert>{errorMessage}</Alert>}
				<Button type="submit" disabled={busy}>
					変更を保存
				</Button>
			</form>
		</Card>
	);
}

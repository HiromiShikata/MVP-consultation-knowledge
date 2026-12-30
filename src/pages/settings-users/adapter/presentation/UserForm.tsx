import { useState } from "react";
import { Alert, Button, Input, Label, Select } from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import type { UserInput } from "../../domain/user";

export type UserFormProps = {
	initial: UserInput | null;
	organizations: ReadonlyArray<{ id: string; name: string }>;
	roles: ReadonlyArray<{ id: string; name: string }>;
	busy: boolean;
	errorMessage: string | null;
	submitLabel: string;
	emailEditable: boolean;
	onSubmit: (input: UserInput) => void;
};

export default function UserForm({
	initial,
	organizations,
	roles,
	busy,
	errorMessage,
	submitLabel,
	emailEditable,
	onSubmit,
}: UserFormProps) {
	const [name, setName] = useState(initial?.name ?? "");
	const [email, setEmail] = useState(initial?.email ?? "");
	const [organizationId, setOrganizationId] = useState(
		initial?.organizationId ?? organizations[0]?.id ?? "",
	);
	const [position, setPosition] = useState(initial?.position ?? "");
	const [experienceStartYear, setExperienceStartYear] = useState(
		initial?.experienceStartYear?.toString() ?? "",
	);
	const [roleIds, setRoleIds] = useState<string[]>(initial?.roleIds ?? []);
	return (
		<form
			className="form-stack"
			aria-label="利用者"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit({
					name,
					email,
					organizationId,
					roleIds,
					position: position.trim() || null,
					experienceStartYear:
						experienceStartYear === "" ? null : Number(experienceStartYear),
				});
			}}
		>
			<Label htmlFor="user-name">氏名</Label>
			<Input
				id="user-name"
				required
				value={name}
				onChange={(event) => setName(event.target.value)}
			/>
			<Label htmlFor="user-email">メールアドレス</Label>
			<Input
				id="user-email"
				type="email"
				required
				disabled={!emailEditable}
				value={email}
				onChange={(event) => setEmail(event.target.value)}
			/>
			<Label htmlFor="user-organization">所属組織</Label>
			<Select
				id="user-organization"
				required
				value={organizationId}
				onChange={(event) => setOrganizationId(event.target.value)}
			>
				{organizations.map((organization) => (
					<option key={organization.id} value={organization.id}>
						{organization.name}
					</option>
				))}
			</Select>
			<Label htmlFor="user-position">役職</Label>
			<Input
				id="user-position"
				value={position}
				placeholder="記録なし"
				onChange={(event) => setPosition(event.target.value)}
			/>
			<Label htmlFor="user-experience-start">経験開始年</Label>
			<Input
				id="user-experience-start"
				type="number"
				min="1"
				max={new Date().getUTCFullYear()}
				step="1"
				value={experienceStartYear}
				placeholder="記録なし"
				onChange={(event) => setExperienceStartYear(event.target.value)}
			/>
			<fieldset className="form-stack">
				<legend>ロール</legend>
				{roles.map((role) => (
					<label key={role.id}>
						<input
							type="checkbox"
							checked={roleIds.includes(role.id)}
							onChange={() =>
								setRoleIds(
									roleIds.includes(role.id)
										? roleIds.filter((id) => id !== role.id)
										: [...roleIds, role.id],
								)
							}
						/>{" "}
						{role.name}
					</label>
				))}
			</fieldset>
			{errorMessage && <Alert>{errorMessage}</Alert>}
			<Button type="submit" disabled={busy}>
				{submitLabel}
			</Button>
		</form>
	);
}

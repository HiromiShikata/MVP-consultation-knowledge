import { useState } from "react";
import { Alert, Button, Input, Label, Select } from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import type { OrganizationInput } from "../repository/useOrganizations";

export type OrganizationFormProps = {
	initialName: string;
	initialParentId: string | null;
	parentOptions: ReadonlyArray<{ id: string; name: string }>;
	busy: boolean;
	errorMessage: string | null;
	submitLabel: string;
	onSubmit: (input: OrganizationInput) => void;
};

export default function OrganizationForm({
	initialName,
	initialParentId,
	parentOptions,
	busy,
	errorMessage,
	submitLabel,
	onSubmit,
}: OrganizationFormProps) {
	const [name, setName] = useState(initialName);
	const [parentId, setParentId] = useState(initialParentId ?? "");
	return (
		<form
			className="form-stack"
			aria-label="組織"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit({ name, parentId: parentId === "" ? null : parentId });
			}}
		>
			<Label htmlFor="organization-name">組織名</Label>
			<Input
				id="organization-name"
				required
				value={name}
				onChange={(event) => setName(event.target.value)}
			/>
			<Label htmlFor="organization-parent">親組織</Label>
			<Select
				id="organization-parent"
				value={parentId}
				onChange={(event) => setParentId(event.target.value)}
			>
				<option value="">なし（最上位）</option>
				{parentOptions.map((option) => (
					<option key={option.id} value={option.id}>
						{option.name}
					</option>
				))}
			</Select>
			{errorMessage && <Alert>{errorMessage}</Alert>}
			<Button type="submit" disabled={busy}>
				{submitLabel}
			</Button>
		</form>
	);
}

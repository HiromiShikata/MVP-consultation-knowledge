import { useState } from "react";
import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import "./RoleForm.css";
import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
import {
	availablePermissionKeys,
	PERMISSION_LABELS,
	type PermissionKey,
} from "../../../../domain/entity/Permission";
import type { RoleViewScope } from "../../../../domain/entity/Role";
import {
	VIEW_SCOPE_KINDS,
	VIEW_SCOPE_LABELS,
	type RoleInput,
} from "../../domain/role";

export type RoleFormProps = {
	initial: RoleInput | null;
	organizations: ReadonlyArray<{ id: string; name: string }>;
	readOnly: boolean;
	busy: boolean;
	errorMessage: string | null;
	submitLabel: string;
	onSubmit: (input: RoleInput) => void;
	onDelete?: () => void;
};

const scopeFrom = (
	kind: RoleViewScope["kind"],
	organizationIds: string[],
	includeChildren: boolean,
): RoleViewScope => {
	switch (kind) {
		case "selectedOrganizations":
			return { kind, organizationIds, includeChildren };
		case "ownConsultations":
		case "belongingOrganization":
		case "wholeTenant":
			return { kind };
	}
};

export default function RoleForm({
	initial,
	organizations,
	readOnly,
	busy,
	errorMessage,
	submitLabel,
	onSubmit,
	onDelete,
}: RoleFormProps) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const [name, setName] = useState(initial?.name ?? "");
	const [permissions, setPermissions] = useState<PermissionKey[]>(
		initial?.permissions ?? [],
	);
	const initialScope = initial?.viewScope ?? { kind: "ownConsultations" };
	const [kind, setKind] = useState<RoleViewScope["kind"]>(initialScope.kind);
	const [organizationIds, setOrganizationIds] = useState<string[]>(
		initialScope.kind === "selectedOrganizations"
			? initialScope.organizationIds
			: [],
	);
	const [includeChildren, setIncludeChildren] = useState(
		initialScope.kind === "selectedOrganizations"
			? initialScope.includeChildren
			: false,
	);
	const toggle = <T extends string>(list: T[], value: T): T[] =>
		list.includes(value)
			? list.filter((item) => item !== value)
			: [...list, value];
	return (
		<form
			aria-label="ロール"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit({
					name,
					permissions,
					viewScope: scopeFrom(kind, organizationIds, includeChildren),
				});
			}}
		>
			<SectionCard title="基本情報">
				<div className="form-stack">
					<Label htmlFor="role-name">ロール名</Label>
					<Input
						id="role-name"
						required
						disabled={readOnly}
						value={name}
						onChange={(event) => setName(event.target.value)}
					/>
				</div>
			</SectionCard>
			<SectionCard title="業務権限">
				<fieldset disabled={readOnly} className="form-stack">
					<legend className="visually-hidden">業務権限</legend>
					{availablePermissionKeys(paidSignUpEnabled).map((key) => (
						<label key={key}>
							<input
								type="checkbox"
								checked={permissions.includes(key)}
								onChange={() => setPermissions(toggle(permissions, key))}
							/>{" "}
							{PERMISSION_LABELS[key]}
						</label>
					))}
				</fieldset>
			</SectionCard>
			<SectionCard title="見られる範囲">
				<fieldset disabled={readOnly} className="form-stack">
					<legend className="visually-hidden">見られる範囲</legend>
					{VIEW_SCOPE_KINDS.map((scopeKind) => (
						<label key={scopeKind}>
							<input
								type="radio"
								name="view-scope"
								value={scopeKind}
								checked={kind === scopeKind}
								onChange={() => setKind(scopeKind)}
							/>{" "}
							{VIEW_SCOPE_LABELS[scopeKind]}
						</label>
					))}
					{kind === "selectedOrganizations" && (
						<>
							{organizations.map((organization) => (
								<label key={organization.id}>
									<input
										type="checkbox"
										checked={organizationIds.includes(organization.id)}
										onChange={() =>
											setOrganizationIds(
												toggle(organizationIds, organization.id),
											)
										}
									/>{" "}
									{organization.name}
								</label>
							))}
							<label>
								<input
									type="checkbox"
									checked={includeChildren}
									onChange={(event) => setIncludeChildren(event.target.checked)}
								/>{" "}
								下の組織も含める
							</label>
						</>
					)}
				</fieldset>
			</SectionCard>
			{errorMessage && <Alert>{errorMessage}</Alert>}
			{!readOnly && (
				<div className="row role-form-actions">
					<Button type="submit" disabled={busy}>
						{submitLabel}
					</Button>
					{onDelete && (
						<Button
							type="button"
							variant="danger-outline"
							disabled={busy}
							onClick={onDelete}
						>
							削除
						</Button>
					)}
				</div>
			)}
		</form>
	);
}

import { useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, Button, Input, PageHeading } from "../../components/ui";
import OrganizationCsvImportForm from "./adapter/presentation/OrganizationCsvImportForm";
import OrganizationForm from "./adapter/presentation/OrganizationForm";
import OrganizationListTable from "./adapter/presentation/OrganizationListTable";
import {
	createOrganization,
	importOrganizationCsv,
	updateOrganization,
	useOrganizations,
	type OrganizationCsvResult,
	type OrganizationInput,
} from "./adapter/repository/useOrganizations";
import {
	organizationAndDescendantIds,
	organizationRows,
	type OrganizationSummary,
} from "./domain/organizationRows";

export type SettingsOrganizationsView =
	| { screen: "list"; q: string }
	| { screen: "new" }
	| { screen: "edit"; organizationId: string }
	| { screen: "import" };

export type SettingsOrganizationsPageProps = {
	tenantSlug: string;
	view: SettingsOrganizationsView;
};

export default function SettingsOrganizationsPage({
	tenantSlug,
	view,
}: SettingsOrganizationsPageProps) {
	const { organizations, loadError, reload } = useOrganizations();
	if (loadError) return <Alert>組織を読み込めませんでした</Alert>;
	if (organizations === null) return <p>読み込み中</p>;
	const base = `/t/${tenantSlug}/settings/organizations`;
	switch (view.screen) {
		case "list":
			return (
				<OrganizationList
					tenantSlug={tenantSlug}
					organizations={organizations}
					initialQuery={view.q}
				/>
			);
		case "new":
			return (
				<>
					<PageHeading title="組織を登録" />
					<OrganizationEditor
						key="new"
						organizations={organizations}
						initial={null}
						onSaved={() => navigateInApp(base)}
						reload={reload}
					/>
				</>
			);
		case "edit": {
			const organization = organizations.find(
				(row) => row.id === view.organizationId,
			);
			if (!organization) return <Alert>組織が見つかりません</Alert>;
			return (
				<>
					<PageHeading title="組織を編集" />
					<OrganizationEditor
						key={organization.id}
						organizations={organizations}
						initial={organization}
						onSaved={() => navigateInApp(base)}
						reload={reload}
					/>
				</>
			);
		}
		case "import":
			return <OrganizationImport base={base} reload={reload} />;
	}
}

function OrganizationList({
	tenantSlug,
	organizations,
	initialQuery,
}: {
	tenantSlug: string;
	organizations: OrganizationSummary[];
	initialQuery: string;
}) {
	const [query, setQuery] = useState(initialQuery);
	const rows = organizationRows(organizations).filter((row) =>
		row.name.includes(query),
	);
	const base = `/t/${tenantSlug}/settings/organizations`;
	return (
		<>
			<PageHeading title="組織" />
			<div className="row">
				<Input
					aria-label="組織名で検索"
					placeholder="組織名で検索"
					value={query}
					onChange={(event) => {
						setQuery(event.target.value);
						history.replaceState(
							null,
							"",
							`${base}?q=${encodeURIComponent(event.target.value)}`,
						);
					}}
				/>
				<Button type="button" onClick={() => navigateInApp(`${base}/new`)}>
					組織を登録
				</Button>
				<Button
					type="button"
					variant="secondary"
					onClick={() => navigateInApp(`${base}/import`)}
				>
					一括登録
				</Button>
				<a href="/api/organizations/csv">CSV を書き出す</a>
			</div>
			<OrganizationListTable rows={rows} tenantSlug={tenantSlug} />
		</>
	);
}

function OrganizationEditor({
	organizations,
	initial,
	onSaved,
	reload,
}: {
	organizations: OrganizationSummary[];
	initial: OrganizationSummary | null;
	onSaved: () => void;
	reload: () => void;
}) {
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const excluded = initial
		? organizationAndDescendantIds(organizations, initial.id)
		: [];
	const parentOptions = organizations.filter(
		(organization) => !excluded.includes(organization.id),
	);
	const save = (input: OrganizationInput) => {
		setBusy(true);
		setErrorMessage(null);
		const request = initial
			? updateOrganization(initial.id, input)
			: createOrganization(input);
		request
			.then(() => {
				reload();
				onSaved();
			})
			.catch(() => setErrorMessage("組織を保存できませんでした"))
			.finally(() => setBusy(false));
	};
	return (
		<OrganizationForm
			initialName={initial?.name ?? ""}
			initialParentId={initial?.parentId ?? null}
			parentOptions={parentOptions}
			busy={busy}
			errorMessage={errorMessage}
			submitLabel={initial ? "保存" : "登録"}
			onSubmit={save}
		/>
	);
}

function OrganizationImport({
	base,
	reload,
}: {
	base: string;
	reload: () => void;
}) {
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [result, setResult] = useState<OrganizationCsvResult | null>(null);
	return (
		<>
			<PageHeading title="組織の一括登録" />
			<OrganizationCsvImportForm
				busy={busy}
				errorMessage={errorMessage}
				result={result}
				onSubmit={(csvText) => {
					setBusy(true);
					setErrorMessage(null);
					importOrganizationCsv(csvText)
						.then((response) => {
							setResult(response);
							if (response.ok) {
								reload();
								navigateInApp(base);
							}
						})
						.catch(() => setErrorMessage("CSV を登録できませんでした"))
						.finally(() => setBusy(false));
				}}
			/>
		</>
	);
}

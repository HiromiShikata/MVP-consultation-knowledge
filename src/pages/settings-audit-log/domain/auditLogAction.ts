export type AuditLogItem = {
	id: string;
	userId: string;
	action: string;
	targetType: string;
	targetId: string | null;
	occurredAtIso: string;
	clientIp: string;
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
	profileUpdate: "プロフィールを更新",
	userCreate: "利用者を作成",
	userImport: "利用者を取り込み",
	userUpdate: "利用者を更新",
	userStatusUpdate: "利用者の状態を更新",
	userGrantsUpdate: "利用者の権限を更新",
	organizationImport: "組織を取り込み",
	roleCreate: "ロールを作成",
	roleUpdate: "ロールを更新",
	roleDelete: "ロールを削除",
	invitationAccept: "招待を受け入れ",
	tenantSettingsUpdate: "テナント設定を更新",
	logout: "ログアウト",
	login: "ログイン",
	organizationCreate: "組織を作成",
	organizationUpdate: "組織を更新",
	invitationCreate: "招待を作成",
	tenantStatusUpdate: "テナントの状態を更新",
	signUp: "申込みを受け付け",
	termsAgree: "規約に同意",
	contractSubscribe: "契約を開始",
	contractCancelRequest: "解約を申告",
	contractCancelResume: "解約の申告を取り消し",
	contractEnd: "契約を終了",
	paymentSucceeded: "支払いが成功",
	paymentFailed: "支払いが失敗",
	dataExportRequest: "データを書き出し",
	dataExportDownload: "書き出したファイルをダウンロード",
	identityProviderUpdate: "SSO の設定を更新",
	twoFactorEnable: "二要素認証を設定",
	twoFactorDisable: "二要素認証を解除",
	passwordReset: "パスワードを再設定",
	backupCodeUse: "予備のコードでサインイン",
	tenantDataPurge: "契約終了後のデータを削除",
	signIn: "サインイン",
};

const AUDIT_TARGET_TYPE_LABELS: Record<string, string> = {
	user: "利用者",
	role: "ロール",
	organization: "組織",
	invitation: "招待",
	tenant: "テナント",
	session: "セッション",
	contract: "契約",
	payment: "支払い",
	export: "書き出し",
	identityProvider: "SSO",
	twoFactor: "二要素認証",
};

export function auditTargetTypeLabel(targetType: string): string {
	return AUDIT_TARGET_TYPE_LABELS[targetType] ?? targetType;
}

export function auditActionLabel(action: string): string {
	return AUDIT_ACTION_LABELS[action] ?? action;
}

type NamedItem = { id: string; name: string };

export type AuditNameSources = {
	users: readonly NamedItem[] | null;
	roles: readonly NamedItem[] | null;
	organizations: readonly NamedItem[] | null;
};

export function auditUserName(
	userId: string,
	users: AuditNameSources["users"],
): string {
	if (users === null) return "";
	return users.find((user) => user.id === userId)?.name ?? "全テナント管理者";
}

export function auditTargetName(
	{ targetType, targetId }: Pick<AuditLogItem, "targetType" | "targetId">,
	sources: AuditNameSources,
): string | null {
	if (targetId === null) return null;
	const candidates: Record<string, readonly NamedItem[] | null> = {
		user: sources.users,
		invitation: sources.users,
		role: sources.roles,
		organization: sources.organizations,
	};
	return (
		candidates[targetType]?.find((item) => item.id === targetId)?.name ??
		targetId
	);
}

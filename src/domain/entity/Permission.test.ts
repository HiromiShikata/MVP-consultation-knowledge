import { expect, test } from "vitest";
import { PERMISSION_KEYS, PERMISSION_LABELS } from "./Permission";

test("the foundation and paid-service permissions each have a label", () => {
	expect(PERMISSION_KEYS).toEqual([
		"recordConsultation",
		"reviewConsultation",
		"askQuestion",
		"manageReferenceDocuments",
		"manageUsersAndOrganizations",
		"manageTenantSettings",
		"manageContract",
		"exportTenantData",
		"manageIdentityProvider",
	]);
	expect(PERMISSION_KEYS.map((key) => PERMISSION_LABELS[key])).toEqual([
		"相談の記録",
		"記録の確認",
		"記録への質問",
		"資料の管理",
		"利用者と組織の管理",
		"テナントの設定",
		"契約と支払いを管理する",
		"テナントのデータをエクスポートする",
		"SSO を設定する",
	]);
});

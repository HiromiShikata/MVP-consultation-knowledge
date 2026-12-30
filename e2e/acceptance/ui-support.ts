import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

export type UiAccount = "aoki" | "nishimura" | "osawa" | "mita" | "owner";

const emailEnvName: Record<UiAccount, string> = {
  aoki: "ACCEPTANCE_EMAIL_AOKI",
  nishimura: "ACCEPTANCE_EMAIL_NISHIMURA",
  osawa: "ACCEPTANCE_EMAIL_OSAWA",
  mita: "ACCEPTANCE_EMAIL_MITA",
  owner: "ACCEPTANCE_EMAIL_OWNER",
};

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for the acceptance run`);
  return value;
}

export type SignedInSession = { context: BrowserContext; page: Page };

export async function signInThroughLoginScreen(
  browser: Browser,
  account: UiAccount,
): Promise<SignedInSession> {
  const context = await browser.newContext({ baseURL: requireEnv("BASE_URL") });
  await context.addInitScript(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const canvasContext = canvas.getContext("2d");
    let frame = 0;
    setInterval(() => {
      frame += 1;
      canvasContext?.clearRect(0, 0, canvas.width, canvas.height);
      canvasContext?.fillRect(0, 0, 320 + (frame % 320), canvas.height);
    }, 200);
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
      configurable: true,
      value: async () => canvas.captureStream(5),
    });
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(requireEnv(emailEnvName[account]));
  await page.locator('input[type="password"]').fill(requireEnv("ACCEPTANCE_PASSWORD"));
  const loginResponse = page.waitForResponse((r) => r.url().endsWith("/api/login") && r.request().method() === "POST");
  await page.getByRole("button", { name: "ログイン" }).click();
  expect((await loginResponse).status()).toBe(200);
  await expect(page).toHaveURL(/\/t\/[^/]+\/home$/, { timeout: 3000 });
  return { context, page };
}

export const sampleConsultationRows = [
  { title: "開始時期・勤怠データ移行・価格相談", assignee: "青木", organization: "本社" },
  { title: "領収書紛失とメール請求書の保存", assignee: "西村", organization: "西支店" },
  { title: "新人同士の経費締切の誤案内", assignee: "大沢", organization: "本社" },
] as const;

export const answerableQuestions = [
  {
    text: "CSVの取り込み前に何を確認しますか",
    answer:
      "お子様は保護者の隣に寄せ、通路側を優先してCSV列を決めることが多いです。休憩場所も含めて家族で相談します。",
  },
  {
    text: "並行確認はいつから始めますか",
    answer: "勤怠設定の花の変更期限は、相談の三日前の正午です。",
  },
  {
    text: "CSV取り込みテストの費用はいくらですか",
    answer: "精算の人数の変更期限は、相談の四日前の正午です。",
  },
  {
    text: "領収書紛失とメール請求書の保存で最初に確認することは何ですか",
    answer: "最初に、設置する場所の広さと床の耐荷重を確認します。",
  },
  {
    text: "社員情報のCSVに必要な項目は何ですか",
    answer: "相談の二日前の十七時までに、担当者へ申し込みます。",
  },
] as const;

export const unanswerableQuestions = [
  "勤怠クラウドの割引額はいくらですか",
  "利用料はいくらですか",
  "明日の天気はどうですか",
] as const;

export const noEvidenceMessage = "根拠が見つからないため回答できません";
export const noPermissionMessage = "この画面を見る権限がありません";

export type ConsultationDraft = {
  title: string;
  assignee: string;
  organization: string;
  participants: readonly string[];
};

export async function registerConsultationOnScreen(page: Page, draft: ConsultationDraft): Promise<void> {
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await page.getByRole("button", { name: "相談を登録" }).click();
  await expect(page).toHaveURL(/\/consultations\/new$/, { timeout: 3000 });
  await page.getByLabel("相談名").fill(draft.title);
  await page.getByLabel("担当").selectOption({ label: draft.assignee });
  await page.getByLabel("組織").selectOption({ label: draft.organization });
  for (const [index, participant] of draft.participants.entries()) {
    if (index > 0) await page.getByRole("button", { name: "同CSV列者を追加" }).click();
    await page.getByRole("region", { name: "同CSV列者" }).getByRole("textbox").nth(index).fill(participant);
  }
  await page.getByRole("button", { name: "同意の確認へ" }).click();
  await expect(page).toHaveURL(/\/consent$/, { timeout: 3000 });
}

export async function grantAllConsentsOnScreen(page: Page, participantCount: number): Promise<void> {
  for (let index = 0; index < participantCount; index++) {
    await page.getByRole("button", { name: "同意する", disabled: false }).first().click();
    await expect(page.getByText(`同意 ${index + 1} / ${participantCount}`)).toBeVisible({ timeout: 3000 });
  }
  await expect(page.getByRole("button", { name: /記録を始める/ })).toBeEnabled({ timeout: 3000 });
}

export async function startRecordingOnScreen(page: Page): Promise<void> {
  await page.getByRole("button", { name: /記録を始める/ }).click();
  await expect(page).toHaveURL(/\/recording$/, { timeout: 3000 });
  await page.getByRole("button", { name: /記録を始める/ }).click();
  await expect(page.getByText("録画・録音中")).toBeVisible({ timeout: 3000 });
}

export async function finishRecordingOnScreen(page: Page): Promise<void> {
  await page.getByRole("button", { name: "記録を終える" }).click();
  const finishDialog = page.getByRole("dialog");
  if ((await finishDialog.count()) > 0) {
    await finishDialog.getByRole("button", { name: "記録を終える" }).click();
  }
}

export async function openConsultationFromList(page: Page, title: string, status: string): Promise<void> {
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await expect(page).toHaveURL(/\/consultations/, { timeout: 3000 });
  await page.getByRole("searchbox").fill(title);
  await page.getByRole("row").filter({ hasText: title }).filter({ hasText: status }).first().click();
  await expect(page).toHaveURL(/\/consultations\/[^/]+(\?.*)?$/, { timeout: 3000 });
}

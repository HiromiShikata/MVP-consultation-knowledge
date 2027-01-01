import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  expect,
  test as base,
  type APIRequestContext,
  type BrowserContext,
} from "@playwright/test";

export { expect };

export type Account = "aoki" | "nishimura" | "osawa" | "mita" | "owner" | "otherTenant";

const emailEnvName: Record<Account, string> = {
  aoki: "ACCEPTANCE_EMAIL_AOKI",
  nishimura: "ACCEPTANCE_EMAIL_NISHIMURA",
  osawa: "ACCEPTANCE_EMAIL_OSAWA",
  mita: "ACCEPTANCE_EMAIL_MITA",
  owner: "ACCEPTANCE_EMAIL_OWNER",
  otherTenant: "ACCEPTANCE_EMAIL_OTHER_TENANT",
};

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for the acceptance run`);
  return value;
}

export const userIdOf = {
  aoki: () => requireEnv("ACCEPTANCE_ID_AOKI"),
  nishimura: () => requireEnv("ACCEPTANCE_ID_NISHIMURA"),
  osawa: () => requireEnv("ACCEPTANCE_ID_OSAWA"),
  mita: () => requireEnv("ACCEPTANCE_ID_MITA"),
};

export const orgIdOf = {
  honsha: () => requireEnv("ACCEPTANCE_ORG_HONSHA"),
  honshaSodan: () => requireEnv("ACCEPTANCE_ORG_HONSHA_SODAN"),
  nishiSodan: () => requireEnv("ACCEPTANCE_ORG_NISHI_SODAN"),
};

type Fixtures = {
  signedIn: (account: Account) => Promise<APIRequestContext>;
};

export const test = base.extend<Fixtures>({
  signedIn: async ({ browser }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async (account) => {
      const context = await browser.newContext({ baseURL: requireEnv("BASE_URL") });
      contexts.push(context);
      const page = await context.newPage();
      await page.goto("/login");
      await page.locator('input[type="email"]').fill(requireEnv(emailEnvName[account]));
      await page.locator('input[type="password"]').fill(requireEnv("ACCEPTANCE_PASSWORD"));
      const loginResponse = page.waitForResponse((r) => r.url().endsWith("/api/login") && r.request().method() === "POST");
      await page.getByRole("button", { name: "ログイン" }).click();
      expect((await loginResponse).status()).toBe(200);
      await page.close();
      return context.request;
    });
    for (const context of contexts) await context.close();
  },
});

export type ApiResult = { status: number; body: any };

export async function call(
  api: APIRequestContext,
  method: string,
  path: string,
  data?: Buffer | object,
  headers?: Record<string, string>,
): Promise<ApiResult> {
  const response = await api.fetch(path, { method, data, headers, failOnStatusCode: false });
  const text = await response.text();
  return { status: response.status(), body: text === "" ? null : JSON.parse(text) };
}

export async function rawGet(api: APIRequestContext, path: string) {
  const response = await api.fetch(path, { failOnStatusCode: false });
  return {
    status: response.status(),
    contentType: response.headers()["content-type"] ?? "",
    body: await response.body(),
  };
}

export function sha256(body: Buffer): string {
  return createHash("sha256").update(body).digest("hex");
}

export const CHUNK_DATA_BYTES = 1920000;

export function wavChunk(lastByte = 0): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + CHUNK_DATA_BYTES, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(CHUNK_DATA_BYTES, 40);
  const data = Buffer.alloc(CHUNK_DATA_BYTES);
  data[CHUNK_DATA_BYTES - 1] = lastByte;
  return Buffer.concat([header, data]);
}

export type ParticipantRef = {
  id: string;
  displayName: string;
  position: number;
  consent: { decision: string } | null;
};

export type ConsultationRef = {
  id: string;
  status: string;
  participants: ParticipantRef[];
};

export async function createConsultation(
  api: APIRequestContext,
  input: {
    title: string;
    assigneeUserId: string;
    organizationId: string;
    participantNames: string[];
    referenceDocumentIds?: string[];
  },
): Promise<ConsultationRef> {
  const result = await call(api, "POST", "/api/consultations", {
    title: input.title,
    assigneeUserId: input.assigneeUserId,
    organizationId: input.organizationId,
    referenceDocumentIds: input.referenceDocumentIds ?? [],
    participants: input.participantNames.map((displayName) => ({ displayName })),
  });
  expect(result.status).toBe(201);
  return { id: result.body.id, status: result.body.status, participants: result.body.participants };
}

export function participantAt(consultation: ConsultationRef, position: number): ParticipantRef {
  const found = consultation.participants.find((item) => item.position === position);
  if (!found) throw new Error(`no participant at position ${position}`);
  return found;
}

export async function grantAllConsents(api: APIRequestContext, consultation: ConsultationRef) {
  const notice = await call(api, "GET", "/api/privacy-notice");
  expect(notice.status).toBe(200);
  for (const participant of consultation.participants) {
    const result = await call(
      api,
      "PUT",
      `/api/consultations/${consultation.id}/participants/${participant.id}/consent`,
      { decision: "granted", privacyNoticeVersionId: notice.body.id },
    );
    expect(result.status).toBe(200);
  }
}

export async function startRecording(
  api: APIRequestContext,
  consultationId: string,
  source: "live" | "upload",
  recordingId: string = randomUUID(),
): Promise<{ recordingId: string; result: ApiResult }> {
  const body = source === "live" ? { source, startedAt: new Date().toISOString() } : { source };
  const result = await call(
    api,
    "PUT",
    `/api/consultations/${consultationId}/recordings/${recordingId}`,
    body,
  );
  return { recordingId, result };
}

export function chunkPath(consultationId: string, recordingId: string, sequence: number): string {
  return `/api/consultations/${consultationId}/recordings/${recordingId}/audio-chunks/${sequence}`;
}

export async function putChunk(
  api: APIRequestContext,
  consultationId: string,
  recordingId: string,
  sequence: number,
  body: Buffer,
): Promise<ApiResult> {
  return call(api, "PUT", chunkPath(consultationId, recordingId, sequence), body, {
    "Content-Type": "audio/wav",
    "X-Chunk-Sha256": sha256(body),
  });
}

export async function finishRecording(
  api: APIRequestContext,
  consultationId: string,
  recordingId: string,
  source: "live" | "upload",
): Promise<ApiResult> {
  const body = source === "live" ? { endedAt: new Date().toISOString() } : {};
  return call(
    api,
    "POST",
    `/api/consultations/${consultationId}/recordings/${recordingId}/finish`,
    body,
  );
}

export async function transcribeUntilDone(
  api: APIRequestContext,
  consultationId: string,
): Promise<ApiResult> {
  let last: ApiResult = { status: 0, body: null };
  for (let attempt = 0; attempt < 10; attempt++) {
    last = await call(api, "POST", `/api/consultations/${consultationId}/transcription-steps`);
    if (last.body?.status !== "transcribing") break;
  }
  return last;
}

export async function passagesOf(api: APIRequestContext, consultationId: string) {
  const result = await call(api, "GET", `/api/consultations/${consultationId}/passages?limit=100`);
  expect(result.status).toBe(200);
  return result.body;
}

export type SampleNo = 1 | 2 | 3;

export const sampleTitle: Record<SampleNo, string> = {
  1: "開始時期・勤怠データ移行・価格相談",
  2: "領収書紛失とメール請求書の保存",
  3: "新人同士の経費締切の誤案内",
};

export const sampleChunks: Record<SampleNo, number> = { 1: 3, 2: 2, 3: 2 };

export const samplePassageCount: Record<SampleNo, number> = { 1: 14, 2: 8, 3: 8 };

export const sampleParticipants: Record<SampleNo, string[]> = {
  1: ["顧客 担当A", "顧客 担当B"],
  2: ["顧客 担当B", "顧客 担当C"],
  3: ["C 家 担当A"],
};

export const sampleAssignee: Record<SampleNo, "aoki" | "nishimura" | "osawa"> = {
  1: "aoki",
  2: "nishimura",
  3: "osawa",
};

export const sampleOrganization: Record<SampleNo, () => string> = {
  1: orgIdOf.honshaSodan,
  2: orgIdOf.nishiSodan,
  3: orgIdOf.honshaSodan,
};

export type SpeakerRole = "staff" | "P1" | "P2";

export const speakerPlan: Record<SampleNo, Array<[number, SpeakerRole]>> = {
  1: [
    [4000, "staff"],
    [12000, "staff"],
    [24000, "P1"],
    [38000, "staff"],
    [52000, "P1"],
    [70000, "staff"],
    [84000, "P1"],
    [96000, "staff"],
    [122000, "staff"],
    [128000, "P1"],
    [134000, "staff"],
    [146000, "P2"],
    [162000, "staff"],
    [170000, "staff"],
  ],
  2: [
    [6000, "staff"],
    [20000, "staff"],
    [34000, "P1"],
    [48000, "staff"],
    [62000, "staff"],
    [80000, "P2"],
    [94000, "staff"],
    [110000, "staff"],
  ],
  3: [
    [5000, "staff"],
    [19000, "staff"],
    [33000, "staff"],
    [47000, "staff"],
    [61000, "P1"],
    [75000, "staff"],
    [90000, "staff"],
    [104000, "staff"],
  ],
};

export const sampleSummary: Record<
  SampleNo,
  { desireText: string; decisionText: string; decisionReasonText: string; nextActionText: string }
> = {
  1: {
    desireText: "白を基調にした勤怠設定。先方が希望していた資料も添えたい",
    decisionText: "白を基調に、青系の花を差し色で入れる",
    decisionReasonText: "先方が希望していた資料を入れたいというご希望のため",
    nextActionText: "在庫状況を確認し、代替品も併記して見積もりを更新",
  },
  2: {
    desireText: "和室に合う経費精算の候補を知りたい",
    decisionText: "候補を三つ持参する",
    decisionReasonText: "経費精算の大きさは部屋の幅で決めるのが確実なため",
    nextActionText: "次回に候補を持参",
  },
  3: {
    desireText: "新人同士の経費締切の誤案内の流れを知りたい",
    decisionText: "申込書を記入してもらう",
    decisionReasonText: "手続きは申込書から始まるため",
    nextActionText: "手続き完了まで約二週間の連絡",
  },
};

export const quotes = {
  seating04: "CSV取り込み前に、社員番号・日付・出退勤時刻・休憩の列と件数を確認します。",
  seating05: "取り込み前に、対象月と列の対応を担当者と確認します。",
  sample08: "在庫のある部材からお選びいただけます。開始月は設定確認とテスト取込の完了後に確定します。",
  sampleDoc02: "料金ページの現行プランを確認してから案内します。",
  sample09: "標準の一回のCSV取込テストと照合は導入支援に含みます。",
  sample01: "精算書に乗車日・区間・金額・支払方法と紛失理由を記録します。",
  kyoka01: "CSVは複製環境で一度取り込み、件数と合計時間を照合します。",
};

export const answers = {
  seating: "お子様は保護者の隣に寄せ、通路側を優先して席を決めることが多いです。休憩場所も含めて家族で相談します。",
  sampleA: "勤怠設定の花の変更期限は、相談の三日前の正午です。",
  sampleB: "精算の人数の変更期限は、相談の四日前の正午です。",
  sampleC: "最初に、設置する場所の広さと床の耐荷重を確認します。",
  kyoka: "相談の二日前の十七時までに、担当者へ申し込みます。",
};

export async function createTranscribedSample(
  recorder: APIRequestContext,
  sampleNo: SampleNo,
  source: "live" | "upload" = "upload",
): Promise<ConsultationRef & { recordingId: string }> {
  const consultation = await createConsultation(recorder, {
    title: sampleTitle[sampleNo],
    assigneeUserId: userIdOf[sampleAssignee[sampleNo]](),
    organizationId: sampleOrganization[sampleNo](),
    participantNames: sampleParticipants[sampleNo],
  });
  await grantAllConsents(recorder, consultation);
  const { recordingId, result } = await startRecording(recorder, consultation.id, source);
  expect(result.status).toBe(201);
  for (let sequence = 1; sequence <= sampleChunks[sampleNo]; sequence++) {
    const chunk = await putChunk(recorder, consultation.id, recordingId, sequence, wavChunk());
    expect(chunk.status).toBe(201);
  }
  const finished = await finishRecording(recorder, consultation.id, recordingId, source);
  expect(finished.status).toBe(200);
  const transcribed = await transcribeUntilDone(recorder, consultation.id);
  expect(transcribed.body.status).toBe("awaitingReview");
  return { ...consultation, recordingId };
}

export async function assignSpeakers(
  reviewer: APIRequestContext,
  consultation: ConsultationRef,
  sampleNo: SampleNo,
) {
  const list = await passagesOf(reviewer, consultation.id);
  expect(list.total).toBe(samplePassageCount[sampleNo]);
  for (const [startMs, role] of speakerPlan[sampleNo]) {
    const passage = list.items.find((item: { startMs: number }) => item.startMs === startMs);
    expect(passage).toBeDefined();
    const speaker =
      role === "staff"
        ? { kind: "staff", userId: userIdOf.aoki() }
        : {
            kind: "participant",
            participantId: participantAt(consultation, role === "P1" ? 1 : 2).id,
          };
    const result = await call(
      reviewer,
      "PUT",
      `/api/consultations/${consultation.id}/passages/${passage.id}/speaker`,
      { speaker },
    );
    expect(result.status).toBe(200);
  }
}

export async function saveSampleSummary(
  reviewer: APIRequestContext,
  consultationId: string,
  sampleNo: SampleNo,
) {
  const result = await call(
    reviewer,
    "PUT",
    `/api/consultations/${consultationId}/summary`,
    sampleSummary[sampleNo],
  );
  expect(result.status).toBe(200);
}

export async function reviewAndConfirm(
  reviewer: APIRequestContext,
  consultation: ConsultationRef,
  sampleNo: SampleNo,
) {
  await assignSpeakers(reviewer, consultation, sampleNo);
  await saveSampleSummary(reviewer, consultation.id, sampleNo);
  const confirmed = await call(reviewer, "PUT", `/api/consultations/${consultation.id}/status`, {
    target: "confirmed",
  });
  expect(confirmed.status).toBe(200);
  expect(confirmed.body.status).toBe("confirmed");
}

export async function ask(api: APIRequestContext, text: string): Promise<ApiResult> {
  return call(api, "PUT", `/api/questions/${randomUUID()}`, { text });
}

export function citationsOf(body: { citations?: any[]; answer?: { citations?: any[] } | null }): any[] {
  return body.citations ?? body.answer?.citations ?? [];
}

export function quoteOf(citations: any[], quote: string): any {
  return citations.find((citation) => citation.quote === quote);
}

export function d1Rows<T = Record<string, any>>(sql: string): T[] {
  const wrangler = join(process.cwd(), "node_modules", ".bin", "wrangler");
  const output = execFileSync(
    process.execPath,
    [wrangler, "--config", "wrangler.local.toml", "d1", "execute", "knowledge-foundation", "--local", "--persist-to", requireEnv("KNOWLEDGE_PERSIST_TO"), "--command", sql, "--json"],
    { encoding: "utf8", env: { ...process.env, WRANGLER_HIDE_BANNER: "true" }, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 },
  );
  const start = output.search(/^\[/m);
  if (start < 0) throw new Error(`d1 returned no JSON: ${output.slice(0, 200)}`);
  return JSON.parse(output.slice(start))[0].results as T[];
}

export async function runScheduledJobs(api: APIRequestContext) {
  const response = await api.get("/__scheduled?cron=*+*+*+*+*", { failOnStatusCode: false });
  expect(response.status()).toBe(200);
}

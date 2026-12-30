import { randomUUID } from "node:crypto";
import {
  call,
  createConsultation,
  expect,
  orgIdOf,
  sampleParticipants,
  sampleTitle,
  test,
  userIdOf,
} from "./support";
import { findForbiddenCompanyNames } from "./forbiddenCompanyNames";

const sentence = `${"あ".repeat(99)}。`;
const longParagraph = Array.from({ length: 9 }, () => sentence).join("");

test("9.1-06 資料の本文は段落に分けられ、800 字を超える段落は分割されて登録される", async ({ signedIn }) => {
  const owner = await signedIn("owner");
  const name = `受入の分割確認 ${randomUUID()}`;
  const created = await call(owner, "POST", "/api/reference-documents", {
    name,
    kind: "guide",
    organizationId: orgIdOf.honsha(),
    sharedToChildOrganizations: false,
    contentType: "text/plain",
    text: `${longParagraph}\n\n短い段落です。`,
  });
  expect(created.status).toBe(201);
  expect(created.body.passageCount).toBe(3);
  const detail = await call(owner, "GET", `/api/reference-documents/${created.body.id}`);
  expect(detail.status).toBe(200);
  expect(detail.body.passages.total).toBe(3);
  for (const passage of detail.body.passages.items) {
    expect(passage.text.length).toBeLessThanOrEqual(800);
  }
});

test("9.1-07 子組織に共有した資料は子組織の利用者に見え、共有しない資料は見えない", async ({ signedIn }) => {
  const owner = await signedIn("owner");
  const osawa = await signedIn("osawa");
  const shared = await call(owner, "GET", `/api/reference-documents?q=${encodeURIComponent("勤怠クラウド料金案内")}`);
  expect(shared.body.total).toBe(1);
  const notShared = await call(owner, "GET", `/api/reference-documents?q=${encodeURIComponent("CSV取り込み手順")}`);
  expect(notShared.body.total).toBe(1);
  const sharedFromChild = await call(osawa, "GET", `/api/reference-documents?q=${encodeURIComponent("勤怠クラウド料金案内")}`);
  expect(sharedFromChild.body.total).toBe(1);
  const notSharedFromChild = await call(osawa, "GET", `/api/reference-documents?q=${encodeURIComponent("CSV取り込み手順")}`);
  expect(notSharedFromChild.body.total).toBe(0);
  const detail = await call(osawa, "GET", `/api/reference-documents/${notShared.body.items[0].id}`);
  expect(detail.status).toBe(404);
});

test("9.1-10 相談の一覧の counts は tab と q に関係なく、見られる相談の数と一致する", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const all = await call(aoki, "GET", "/api/consultations?limit=100");
  expect(all.status).toBe(200);
  expect(all.body.total).toBe(all.body.counts.all);
  const filtered = await call(aoki, "GET", `/api/consultations?tab=confirmed&q=${encodeURIComponent("存在しない相談名")}&limit=100`);
  expect(filtered.status).toBe(200);
  expect(filtered.body.total).toBe(0);
  expect(filtered.body.counts).toEqual(all.body.counts);
});

test("9.1-11 一覧は limit と offset に従い、limit の上限は 100", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  // 相談担当 sees only its own consultations, so create enough of them for a second page.
  for (let index = 0; index < 2; index++)
    await createConsultation(aoki, {
      title: sampleTitle[1],
      assigneeUserId: userIdOf.aoki(),
      organizationId: orgIdOf.honshaSodan(),
      participantNames: sampleParticipants[1],
    });
  const full = await call(aoki, "GET", "/api/consultations?limit=100");
  const page = await call(aoki, "GET", "/api/consultations?limit=2&offset=1");
  expect(page.status).toBe(200);
  expect(page.body.limit).toBe(2);
  expect(page.body.offset).toBe(1);
  expect(page.body.total).toBe(full.body.total);
  expect(page.body.items.length).toBe(Math.min(2, full.body.total - 1));
  expect(page.body.items[0].id).toBe(full.body.items[1].id);
  const overLimit = await call(aoki, "GET", "/api/consultations?limit=101");
  expect(overLimit.status).toBe(400);
  expect(overLimit.body.error.code).toBe("invalidRequest");
});

test("9.1-38 見本の相談 1 の名前、担当、組織が §6.6 のとおり一覧に出る", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const list = await call(aoki, "GET", `/api/consultations?q=${encodeURIComponent(sampleTitle[1])}&limit=100`);
  expect(list.status).toBe(200);
  expect(list.body.total).toBeGreaterThanOrEqual(1);
  for (const item of list.body.items) {
    expect(item.title).toBe(sampleTitle[1]);
    expect(item.assignee.name).toContain("青木");
    expect(item.organization.name).toContain("相談部");
  }
});

test("9.2-48 相談と資料の応答に、実在の会社名、人名、個人のメールアドレスを含めない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const list = await call(aoki, "GET", "/api/consultations?limit=100");
  const documents = await call(aoki, "GET", "/api/reference-documents?limit=100");
  const body = JSON.stringify([list.body, documents.body]);
  expect(findForbiddenCompanyNames(body, process.env.ACCEPTANCE_FORBIDDEN_TERMS)).toEqual([]);
  expect(body).not.toMatch(/[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
});


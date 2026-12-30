import { randomUUID } from "node:crypto";
import {
  call,
  citationsOf,
  createTranscribedSample,
  expect,
  orgIdOf,
  reviewAndConfirm,
  test,
  userIdOf,
} from "./support";

test("9.1-17 質問の根拠の後で見られる範囲が狭まると、E29 は根拠を除き citationsRemoved を true にする", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const owner = await signedIn("owner");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const questionId = randomUUID();
  const asked = await call(nishimura, "PUT", `/api/questions/${questionId}`, {
    text: "CSVの取り込み前に何を確認しますか",
  });
  expect(asked.status).toBe(201);
  expect(asked.body.status).toBe("answered");
  const cited = citationsOf(asked.body).filter((citation) => citation.consultationId === consultation.id);
  expect(cited.length).toBeGreaterThan(0);

  const narrowed = await call(owner, "PUT", `/api/users/${userIdOf.nishimura()}/grants`, { roleIds: ["role-consult"] });
  expect(narrowed.status).toBe(200);
  try {
    const detail = await call(nishimura, "GET", `/api/questions/${questionId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.citationsRemoved).toBe(true);
    expect(citationsOf(detail.body).filter((citation) => citation.consultationId === consultation.id)).toEqual([]);
    expect(detail.body.answer).toBeNull();
    expect(detail.body.status).toBe("answered");
  } finally {
    const restored = await call(owner, "PUT", `/api/users/${userIdOf.nishimura()}/grants`, { roleIds: ["role-review"] });
    expect(restored.status).toBe(200);
  }
});

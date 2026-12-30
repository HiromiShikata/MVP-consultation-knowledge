import { randomUUID } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";
import {
  call,
  citationsOf,
  createConsultation,
  createTranscribedSample,
  d1Rows,
  expect,
  grantAllConsents,
  orgIdOf,
  putChunk,
  rawGet,
  reviewAndConfirm,
  runScheduledJobs,
  sampleParticipants,
  sampleTitle,
  startRecording,
  test,
  userIdOf,
  wavChunk,
} from "./support";

const PAST = "2000-01-01T00:00:00.000Z";

async function expireConsultation(api: APIRequestContext, consultationId: string) {
  d1Rows(`UPDATE consultations SET retention_until_at = '${PAST}' WHERE id = '${consultationId}'`);
  await runScheduledJobs(api);
}

test("9.1-32 録音の最後の受信から 10 分が過ぎた recording は failed（recordingTimedOut）になり、registered に戻すと録音は abandoned で新しい録音を作れる", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  await grantAllConsents(aoki, consultation);
  const first = await startRecording(aoki, consultation.id, "upload");
  expect(first.result.status).toBe(201);
  expect((await putChunk(aoki, consultation.id, first.recordingId, 1, wavChunk())).status).toBe(201);
  d1Rows(`UPDATE consultation_recordings SET last_received_at = '${PAST}' WHERE id = '${first.recordingId}'`);
  await runScheduledJobs(aoki);

  const timedOut = await call(aoki, "GET", `/api/consultations/${consultation.id}`);
  expect(timedOut.body.status).toBe("failed");
  expect(timedOut.body.failureCode).toBe("recordingTimedOut");
  expect(timedOut.body.recording.status).toBe("failed");

  const registered = await call(aoki, "PUT", `/api/consultations/${consultation.id}/status`, { target: "registered" });
  expect(registered.status).toBe(200);
  const detail = await call(aoki, "GET", `/api/consultations/${consultation.id}`);
  expect(detail.body.status).toBe("registered");
  expect(detail.body.failureCode).toBeNull();
  expect(d1Rows(`SELECT status FROM consultation_recordings WHERE id = '${first.recordingId}'`)[0].status).toBe("abandoned");

  const second = await startRecording(aoki, consultation.id, "upload");
  expect(second.result.status).toBe(201);
});

test("9.1-33 保存期間を過ぎた相談は purge の後に E1、E3、E15 に出ず、質問は残って expired になり、根拠と回答は消える", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const questionId = randomUUID();
  const asked = await call(aoki, "PUT", `/api/questions/${questionId}`, {
    text: "CSVの取り込み前に何を確認しますか",
  });
  expect(asked.body.status).toBe("answered");
  expect(citationsOf(asked.body).some((citation) => citation.consultationId === consultation.id)).toBe(true);

  await expireConsultation(aoki, consultation.id);

  const listed = await call(aoki, "GET", "/api/consultations?limit=100");
  expect(listed.body.items.some((item: { id: string }) => item.id === consultation.id)).toBe(false);
  expect((await call(aoki, "GET", `/api/consultations/${consultation.id}`)).status).toBe(404);
  expect((await call(aoki, "GET", `/api/consultations/${consultation.id}/passages`)).status).toBe(404);
  const question = await call(aoki, "GET", `/api/questions/${questionId}`);
  expect(question.status).toBe(200);
  expect(question.body.expired).toBe(true);
  expect(question.body.answer).toBeNull();
  expect(d1Rows(`SELECT COUNT(*) AS n FROM question_answers WHERE question_id = '${questionId}'`)[0].n).toBe(0);
  expect(d1Rows(`SELECT COUNT(*) AS n FROM questions WHERE id = '${questionId}'`)[0].n).toBe(1);
  expect(d1Rows(`SELECT COUNT(*) AS n FROM question_answer_consultation_passages WHERE question_id = '${questionId}'`)[0].n).toBe(0);
});

test("9.1-34 purge の後、相談の行に purged_at が入って残り、ai_usage_records.consultation_id は NULL になる", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const usageIds = d1Rows(`SELECT id FROM ai_usage_records WHERE consultation_id = '${consultation.id}'`).map((row) => row.id);
  expect(usageIds.length).toBeGreaterThan(0);

  await expireConsultation(aoki, consultation.id);

  const row = d1Rows(`SELECT purged_at FROM consultations WHERE id = '${consultation.id}'`);
  expect(row.length).toBe(1);
  expect(row[0].purged_at).not.toBeNull();
  const idList = usageIds.map((id) => `'${id}'`).join(",");
  expect(
    d1Rows(`SELECT COUNT(*) AS n FROM ai_usage_records WHERE id IN (${idList}) AND consultation_id IS NULL`)[0].n,
  ).toBe(usageIds.length);
});

test("9.2-46 保存期間を過ぎた相談の録音、画面、発言は、どの endpoint でも返さない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const recording = d1Rows(`SELECT id FROM consultation_recordings WHERE consultation_id = '${consultation.id}'`)[0];
  expect(recording).toBeDefined();
  const base = `/api/consultations/${consultation.id}`;
  expect((await rawGet(nishimura, `${base}/recordings/${recording.id}/audio/1`)).status).toBe(200);

  await expireConsultation(aoki, consultation.id);

  expect((await call(nishimura, "GET", base)).status).toBe(404);
  expect((await call(nishimura, "GET", `${base}/passages`)).status).toBe(404);
  expect((await rawGet(nishimura, `${base}/recordings/${recording.id}/audio/1`)).status).toBe(404);
  expect((await call(nishimura, "GET", `${base}/recordings/${recording.id}/screen-captures`)).status).toBe(404);
  expect((await call(nishimura, "GET", `${base}/summary`)).status).toBe(404);
  expect((await call(nishimura, "GET", `${base}/masks`)).status).toBe(404);
});

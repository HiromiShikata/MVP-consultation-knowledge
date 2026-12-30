import { randomUUID } from "node:crypto";
import {
  call,
  createConsultation,
  createTranscribedSample,
  expect,
  finishRecording,
  grantAllConsents,
  orgIdOf,
  passagesOf,
  putChunk,
  rawGet,
  reviewAndConfirm,
  sampleParticipants,
  sampleTitle,
  startRecording,
  test,
  userIdOf,
  wavChunk,
  ask,
} from "./support";

test("9.1-13 記録だけの利用者は発言の text と expertNote を受けず、音声は 403", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const passages = await passagesOf(aoki, consultation.id);
  expect(passages.total).toBe(14);
  for (const item of passages.items) {
    expect(item).not.toHaveProperty("text");
    expect(item).not.toHaveProperty("expertNote");
  }
  const audio = await call(aoki, "GET", `/api/consultations/${consultation.id}/recordings/${consultation.recordingId}/audio/1`);
  expect(audio.status).toBe(403);
});

test("9.1-14 閲覧のみの利用者は、E8、E10、E7 を 403 で拒まれる", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const mita = await signedIn("mita");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  await grantAllConsents(aoki, consultation);
  const { recordingId } = await startRecording(aoki, consultation.id, "live");
  const started = await startRecording(mita, consultation.id, "live");
  expect(started.result.status).toBe(403);
  expect(started.result.body.error.code).toBe("forbidden");
  const chunk = await putChunk(mita, consultation.id, recordingId, 1, wavChunk());
  expect(chunk.status).toBe(403);
  const finished = await finishRecording(mita, consultation.id, recordingId, "live");
  expect(finished.status).toBe(403);
});

test("9.1-15 別のテナントの利用者は、相談、録音、資料、質問のどの ID にも 404 を受ける", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const other = await signedIn("otherTenant");
  const consultation = await createTranscribedSample(aoki, 1);
  const asked = await ask(aoki, "明日の天気はどうですか");
  const documents = await call(aoki, "GET", "/api/reference-documents?q=" + encodeURIComponent("勤怠設定"));
  const documentId = documents.body.items[0].id;
  const detail = await call(other, "GET", `/api/consultations/${consultation.id}`);
  expect(detail.status).toBe(404);
  expect(detail.body.error.code).toBe("notFound");
  const audio = await rawGet(other, `/api/consultations/${consultation.id}/recordings/${consultation.recordingId}/audio/1`);
  expect(audio.status).toBe(404);
  const reference = await call(other, "GET", `/api/reference-documents/${documentId}`);
  expect(reference.status).toBe(404);
  const question = await call(other, "GET", `/api/questions/${asked.body.id}`);
  expect(question.status).toBe(404);
});

test("9.1-16 見られない組織の相談は、一覧、詳細、質問の根拠のどこにも出ない", async ({ signedIn }) => {
  const nishimura = await signedIn("nishimura");
  const osawa = await signedIn("osawa");
  const title = `見られない組織の確認 ${randomUUID()}`;
  const consultation = await createConsultation(nishimura, {
    title,
    assigneeUserId: userIdOf.nishimura(),
    organizationId: orgIdOf.nishiSodan(),
    participantNames: sampleParticipants[1],
  });
  const detail = await call(osawa, "GET", `/api/consultations/${consultation.id}`);
  expect(detail.status).toBe(404);
  const list = await call(osawa, "GET", `/api/consultations?q=${encodeURIComponent(title)}`);
  expect(list.status).toBe(200);
  expect(list.body.total).toBe(0);
  const passages = await call(osawa, "GET", `/api/consultations/${consultation.id}/passages`);
  expect(passages.status).toBe(404);
});

test("9.2-42 閲覧のみの利用者は、他人の相談の文字起こし、要点、伏せ字を受けない（403）", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const mita = await signedIn("mita");
  const consultation = await createTranscribedSample(aoki, 1);
  const passages = await call(mita, "GET", `/api/consultations/${consultation.id}/passages`);
  expect(passages.status).toBe(403);
  const summary = await call(mita, "GET", `/api/consultations/${consultation.id}/summary`);
  expect(summary.status).toBe(403);
  const masks = await call(mita, "GET", `/api/consultations/${consultation.id}/masks`);
  expect(masks.status).toBe(403);
});

test("9.2-43 別のテナントの利用者の相談の一覧に、このテナントの相談は出ない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const other = await signedIn("otherTenant");
  const consultation = await createConsultation(aoki, {
    title: `テナント分離の確認 ${randomUUID()}`,
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  const list = await call(other, "GET", "/api/consultations?limit=100");
  expect(list.status).toBe(200);
  expect(list.body.items.map((item: { id: string }) => item.id)).not.toContain(consultation.id);
});


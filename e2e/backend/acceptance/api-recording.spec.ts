import { randomUUID } from "node:crypto";
import {
  call,
  createConsultation,
  expect,
  finishRecording,
  grantAllConsents,
  orgIdOf,
  participantAt,
  putChunk,
  sampleParticipants,
  sampleTitle,
  startRecording,
  test,
  userIdOf,
  wavChunk,
} from "./support";

test("9.1-08 同じチャンク番号の再送は同じ内容なら 200 で、保存は 1 件だけ", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  await grantAllConsents(aoki, consultation);
  const { recordingId } = await startRecording(aoki, consultation.id, "upload");
  const body = wavChunk();
  expect((await putChunk(aoki, consultation.id, recordingId, 1, body)).status).toBe(201);
  const resent = await putChunk(aoki, consultation.id, recordingId, 1, body);
  expect(resent.status).toBe(200);
  const finished = await finishRecording(aoki, consultation.id, recordingId, "upload");
  expect(finished.status).toBe(200);
  expect(finished.body.chunkCount).toBe(1);
});

test("9.1-09 欠けたチャンクは sequenceGap で拒まれ、欠けた分だけ送り直すと完了する", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  await grantAllConsents(aoki, consultation);
  const { recordingId } = await startRecording(aoki, consultation.id, "upload");
  expect((await putChunk(aoki, consultation.id, recordingId, 3, wavChunk())).status).toBe(201);
  expect((await putChunk(aoki, consultation.id, recordingId, 1, wavChunk())).status).toBe(201);
  const gap = await finishRecording(aoki, consultation.id, recordingId, "upload");
  expect(gap.status).toBe(409);
  expect(gap.body.error.code).toBe("sequenceGap");
  expect(gap.body.error.missingSequences).toEqual([2]);
  expect((await putChunk(aoki, consultation.id, recordingId, 2, wavChunk())).status).toBe(201);
  const finished = await finishRecording(aoki, consultation.id, recordingId, "upload");
  expect(finished.status).toBe(200);
  expect(finished.body).toMatchObject({ status: "transcribing", chunkCount: 3, durationMs: 180000 });
});

test("9.1-18 同CSV列者 1 人が declined のとき録音は 409 consentIncomplete で作られない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  const notice = await call(aoki, "GET", "/api/privacy-notice");
  const first = participantAt(consultation, 1);
  const second = participantAt(consultation, 2);
  expect(
    (await call(aoki, "PUT", `/api/consultations/${consultation.id}/participants/${first.id}/consent`, {
      decision: "granted",
      privacyNoticeVersionId: notice.body.id,
    })).status,
  ).toBe(200);
  expect(
    (await call(aoki, "PUT", `/api/consultations/${consultation.id}/participants/${second.id}/consent`, {
      decision: "declined",
      privacyNoticeVersionId: notice.body.id,
    })).status,
  ).toBe(200);
  const started = await startRecording(aoki, consultation.id, "live");
  expect(started.result.status).toBe(409);
  expect(started.result.body.error.code).toBe("consentIncomplete");
  const detail = await call(aoki, "GET", `/api/consultations/${consultation.id}`);
  expect(detail.body.recording).toBeNull();
  expect(detail.body.status).toBe("registered");
});

test("9.1-21 録音が有効な間に別の録音 ID で作ると 409 stateConflict、同じ ID の再送は 200", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  await grantAllConsents(aoki, consultation);
  const first = await startRecording(aoki, consultation.id, "live");
  expect(first.result.status).toBe(201);
  const other = await startRecording(aoki, consultation.id, "live", randomUUID());
  expect(other.result.status).toBe(409);
  expect(other.result.body.error.code).toBe("stateConflict");
  const again = await startRecording(aoki, consultation.id, "live", first.recordingId);
  expect(again.result.status).toBe(200);
});

test("9.2-39 同意の前は、ファイルの録音の作成は consentIncomplete、録音のない相談へのチャンクと完了は拒まれる", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  const upload = await startRecording(aoki, consultation.id, "upload");
  expect(upload.result.status).toBe(409);
  expect(upload.result.body.error.code).toBe("consentIncomplete");
  const recordingId = randomUUID();
  const chunk = await putChunk(aoki, consultation.id, recordingId, 1, wavChunk());
  expect(chunk.status).toBe(409);
  const finished = await finishRecording(aoki, consultation.id, recordingId, "upload");
  expect(finished.status).toBe(409);
});

test("9.1-44 同じ番号のチャンクを違う内容で送ると 409 chunkConflict", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  await grantAllConsents(aoki, consultation);
  const { recordingId } = await startRecording(aoki, consultation.id, "upload");
  expect((await putChunk(aoki, consultation.id, recordingId, 1, wavChunk(0))).status).toBe(201);
  const different = await putChunk(aoki, consultation.id, recordingId, 1, wavChunk(1));
  expect(different.status).toBe(409);
  expect(different.body.error.code).toBe("chunkConflict");
});

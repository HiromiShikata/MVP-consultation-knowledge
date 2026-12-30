import {
  assignSpeakers,
  call,
  createConsultation,
  createTranscribedSample,
  expect,
  orgIdOf,
  passagesOf,
  reviewAndConfirm,
  sampleParticipants,
  sampleTitle,
  saveSampleSummary,
  test,
  userIdOf,
  wavChunk,
  grantAllConsents,
  startRecording,
  putChunk,
  finishRecording,
  transcribeUntilDone,
} from "./support";

test("9.1-22 awaitingReview の間は要点と話者を変えられ、confirmed になると 409 stateConflict", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  const summary = await call(nishimura, "PUT", `/api/consultations/${consultation.id}/summary`, {
    desireText: "白い勤怠設定",
    decisionText: "代替の部材で対応",
    decisionReasonText: "",
    nextActionText: "",
  });
  expect(summary.status).toBe(200);
  const passages = await passagesOf(nishimura, consultation.id);
  const speakerChange = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/passages/${passages.items[0].id}/speaker`,
    { speaker: { kind: "staff", userId: userIdOf.aoki() } },
  );
  expect(speakerChange.status).toBe(200);
  await reviewAndConfirm(nishimura, consultation, 1);
  const afterConfirm = await call(nishimura, "PUT", `/api/consultations/${consultation.id}/summary`, {
    desireText: "変更",
    decisionText: "変更",
    decisionReasonText: "",
    nextActionText: "",
  });
  expect(afterConfirm.status).toBe(409);
  expect(afterConfirm.body.error.code).toBe("stateConflict");
  const speakerAfter = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/passages/${passages.items[0].id}/speaker`,
    { speaker: null },
  );
  expect(speakerAfter.status).toBe(409);
  expect(speakerAfter.body.error.code).toBe("stateConflict");
  const noteAfter = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/passages/${passages.items[0].id}/expert-note`,
    { note: "変更" },
  );
  expect(noteAfter.status).toBe(409);
});

test("9.1-23 confirmed の相談に target confirmed を送ると 200（冪等）", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const again = await call(nishimura, "PUT", `/api/consultations/${consultation.id}/status`, {
    target: "confirmed",
  });
  expect(again.status).toBe(200);
  expect(again.body.status).toBe("confirmed");
});

test("9.1-24 伏せ字の候補に proposed が残ると 409 confirmationIncomplete（unresolved に masks）", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  const masks = await call(nishimura, "GET", `/api/consultations/${consultation.id}/masks`);
  const proposed = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/masks/${masks.body.items[0].id}/decision`,
    { decision: "proposed" },
  );
  expect(proposed.status).toBe(200);
  await assignSpeakers(nishimura, consultation, 1);
  await saveSampleSummary(nishimura, consultation.id, 1);
  const confirm = await call(nishimura, "PUT", `/api/consultations/${consultation.id}/status`, {
    target: "confirmed",
  });
  expect(confirm.status).toBe(409);
  expect(confirm.body.error.code).toBe("confirmationIncomplete");
  expect(confirm.body.error.unresolved).toContain("masks");
});

test("9.1-25 話者が決まっていないと 409 confirmationIncomplete（unresolved に speakers）", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await saveSampleSummary(nishimura, consultation.id, 1);
  const confirm = await call(nishimura, "PUT", `/api/consultations/${consultation.id}/status`, {
    target: "confirmed",
  });
  expect(confirm.status).toBe(409);
  expect(confirm.body.error.code).toBe("confirmationIncomplete");
  expect(confirm.body.error.unresolved).toContain("speakers");
});

test("9.1-26 要点の desireText が空だと 409 confirmationIncomplete（unresolved に summary）", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await assignSpeakers(nishimura, consultation, 1);
  const summary = await call(nishimura, "PUT", `/api/consultations/${consultation.id}/summary`, {
    desireText: "",
    decisionText: "代替の部材で対応",
    decisionReasonText: "",
    nextActionText: "",
  });
  expect(summary.status).toBe(200);
  const confirm = await call(nishimura, "PUT", `/api/consultations/${consultation.id}/status`, {
    target: "confirmed",
  });
  expect(confirm.status).toBe(409);
  expect(confirm.body.error.code).toBe("confirmationIncomplete");
  expect(confirm.body.error.unresolved).toContain("summary");
});

test("9.1-27 文字起こしの AI の失敗で failed になり、transcribing に戻すと処理を再開できる", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: "文字起こしの失敗の確認",
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  await grantAllConsents(aoki, consultation);
  const { recordingId } = await startRecording(aoki, consultation.id, "upload");
  for (let sequence = 1; sequence <= 2; sequence++) {
    expect((await putChunk(aoki, consultation.id, recordingId, sequence, wavChunk())).status).toBe(201);
  }
  expect((await finishRecording(aoki, consultation.id, recordingId, "upload")).status).toBe(200);
  const failed = await transcribeUntilDone(aoki, consultation.id);
  expect(failed.status).toBe(200);
  expect(failed.body.status).toBe("failed");
  expect(failed.body.failureCode).toBe("transcriptionUnavailable");
  const resumed = await call(aoki, "PUT", `/api/consultations/${consultation.id}/status`, {
    target: "transcribing",
  });
  expect(resumed.status).toBe(200);
  expect(resumed.body.status).toBe("transcribing");
});

test("9.1-28 相談名が見本以外なら文字起こしは failed（transcriptionUnavailable）になる", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: "見本以外の相談名",
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  await grantAllConsents(aoki, consultation);
  const { recordingId } = await startRecording(aoki, consultation.id, "upload");
  expect((await putChunk(aoki, consultation.id, recordingId, 1, wavChunk())).status).toBe(201);
  expect((await finishRecording(aoki, consultation.id, recordingId, "upload")).status).toBe(200);
  const failed = await transcribeUntilDone(aoki, consultation.id);
  expect(failed.body.status).toBe("failed");
  expect(failed.body.failureCode).toBe("transcriptionUnavailable");
  const detail = await call(aoki, "GET", `/api/consultations/${consultation.id}`);
  expect(detail.body.status).toBe("failed");
  expect(detail.body.failureCode).toBe("transcriptionUnavailable");
});

test("9.1-29 伏せ字の初期値は accepted で、rejected にすると ■ が消える", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  const passages = await passagesOf(nishimura, consultation.id);
  const target = passages.items.find((item: { startMs: number }) => item.startMs === 12000);
  expect(target.maskedText).toContain("■■");
  expect(target.maskedText).not.toContain("北川");
  const masks = await call(nishimura, "GET", `/api/consultations/${consultation.id}/masks`);
  const mask = masks.body.items.find((item: { passageId: string }) => item.passageId === target.id);
  expect(mask.decision).toBe("accepted");
  const rejected = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/masks/${mask.id}/decision`,
    { decision: "rejected" },
  );
  expect(rejected.status).toBe(200);
  expect(rejected.body.maskedText).toContain("北川");
  expect(rejected.body.maskedText).not.toContain("■");
});

test("9.1-30 accepted の伏せ字と重なる範囲の手動の伏せ字は 409 maskConflict、重ならなければ 201", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  const passages = await passagesOf(nishimura, consultation.id);
  const target = passages.items.find((item: { startMs: number }) => item.startMs === 12000);
  const overlapping = await call(
    nishimura,
    "POST",
    `/api/consultations/${consultation.id}/passages/${target.id}/masks`,
    { startChar: 0, endChar: 2, kind: "personName" },
  );
  expect(overlapping.status).toBe(409);
  expect(overlapping.body.error.code).toBe("maskConflict");
  const separate = await call(
    nishimura,
    "POST",
    `/api/consultations/${consultation.id}/passages/${target.id}/masks`,
    { startChar: 4, endChar: 7, kind: "other" },
  );
  expect(separate.status).toBe(201);
  expect(separate.body.source).toBe("manual");
  expect(separate.body.decision).toBe("accepted");
});

test("9.2-49 文字起こしの直後、話者はすべて未設定（AI は話者の名前を入れない）", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  const passages = await passagesOf(nishimura, consultation.id);
  expect(passages.items.length).toBe(14);
  for (const item of passages.items) {
    expect(item.speaker).toBeNull();
  }
});

test("9.2-50 AI が作った伏せ字の候補は accepted で入り、rejected にならない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  const masks = await call(nishimura, "GET", `/api/consultations/${consultation.id}/masks`);
  expect(masks.body.items.length).toBe(1);
  expect(masks.body.items[0]).toMatchObject({ kind: "personName", source: "ai", decision: "accepted" });
});

test("9.2-45 confirmed の相談は、話者、注記、伏せ字、要点を変えられない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const before = await passagesOf(nishimura, consultation.id);
  const target = before.items[0];
  const speaker = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/passages/${target.id}/speaker`,
    { speaker: null },
  );
  expect(speaker.status).toBe(409);
  const note = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/passages/${target.id}/expert-note`,
    { note: "変更" },
  );
  expect(note.status).toBe(409);
  const masks = await call(nishimura, "GET", `/api/consultations/${consultation.id}/masks`);
  const decision = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/masks/${masks.body.items[0].id}/decision`,
    { decision: "rejected" },
  );
  expect(decision.status).toBe(409);
  const summary = await call(nishimura, "PUT", `/api/consultations/${consultation.id}/summary`, {
    desireText: "変更",
    decisionText: "変更",
    decisionReasonText: "",
    nextActionText: "",
  });
  expect(summary.status).toBe(409);
  const after = await passagesOf(nishimura, consultation.id);
  expect(after.items[0].speaker).toEqual(before.items[0].speaker);
  expect(after.items[0].maskedText).toBe(before.items[0].maskedText);
});

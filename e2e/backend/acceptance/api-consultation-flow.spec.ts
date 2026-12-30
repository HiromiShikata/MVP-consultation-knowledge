import {
  answers,
  ask,
  call,
  citationsOf,
  createConsultation,
  createTranscribedSample,
  expect,
  finishRecording,
  grantAllConsents,
  orgIdOf,
  passagesOf,
  putChunk,
  quoteOf,
  quotes,
  reviewAndConfirm,
  sampleParticipants,
  sampleTitle,
  startRecording,
  test,
  transcribeUntilDone,
  userIdOf,
  wavChunk,
} from "./support";

test("9.1-01 青木が登録し同意と録音を経て文字起こしが awaitingReview になる（ライブ録音）", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const created = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  expect(created.status).toBe("registered");
  await grantAllConsents(aoki, created);
  const { recordingId, result } = await startRecording(aoki, created.id, "live");
  expect(result.status).toBe(201);
  expect(result.body.status).toBe("recording");
  for (let sequence = 1; sequence <= 3; sequence++) {
    const chunk = await putChunk(aoki, created.id, recordingId, sequence, wavChunk());
    expect(chunk.status).toBe(201);
  }
  const finished = await finishRecording(aoki, created.id, recordingId, "live");
  expect(finished.status).toBe(200);
  expect(finished.body).toMatchObject({ status: "transcribing", chunkCount: 3, durationMs: 180000 });
  const done = await transcribeUntilDone(aoki, created.id);
  expect(done.body.status).toBe("awaitingReview");
  const detail = await call(aoki, "GET", `/api/consultations/${created.id}`);
  expect(detail.body.status).toBe("awaitingReview");
  const passages = await passagesOf(aoki, created.id);
  expect(passages.total).toBe(14);
});

test("9.1-02 西村が話者、伏せ字、要点を決めて確認すると confirmed になる", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  const masks = await call(nishimura, "GET", `/api/consultations/${consultation.id}/masks`);
  expect(masks.status).toBe(200);
  expect(masks.body.items.length).toBe(1);
  const maskId = masks.body.items[0].id;
  const accepted = await call(
    nishimura,
    "PUT",
    `/api/consultations/${consultation.id}/masks/${maskId}/decision`,
    { decision: "accepted" },
  );
  expect(accepted.status).toBe(200);
  expect(accepted.body.decision).toBe("accepted");
  await reviewAndConfirm(nishimura, consultation, 1);
  const detail = await call(nishimura, "GET", `/api/consultations/${consultation.id}`);
  expect(detail.body.status).toBe("confirmed");
  expect(detail.body.confirmedAt).not.toBeNull();
});

test("9.1-03 確認後の相談に「取込順」の質問をすると根拠の発言、話者、時刻が付いて答える", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const asked = await ask(aoki, "CSVの取り込み前に何を確認しますか");
  expect(asked.status).toBe(201);
  expect(asked.body.status).toBe("answered");
  const citations = citationsOf(asked.body).filter((citation) => citation.consultationId === consultation.id);
  const seating04 = quoteOf(citations, quotes.seating04);
  const seating05 = quoteOf(citations, quotes.seating05);
  expect(seating04).toBeDefined();
  expect(seating05).toBeDefined();
  expect(seating04.kind).toBe("consultationPassage");
  expect(seating04.startMs).toBe(38000);
  expect(seating04.timeLabel).toBe("0:38");
  expect(seating04.speakerName).toBeTruthy();
  expect(seating05.startMs).toBe(52000);
  expect(seating05.timeLabel).toBe("0:52");
  expect(seating05.speakerName).toBe("顧客 担当A");
  expect(seating04).toHaveProperty("screenCapture");
});

test("9.1-04 §6.5 の答えられる 5 問がすべて answered になり、根拠を含む", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const osawa = await signedIn("osawa");
  const owner = await signedIn("owner");
  const recorders = { 1: aoki, 2: nishimura, 3: osawa } as const;
  for (const sampleNo of [1, 2, 3] as const) {
    const consultation = await createTranscribedSample(recorders[sampleNo], sampleNo);
    await reviewAndConfirm(nishimura, consultation, sampleNo);
  }

  const seating = await ask(aoki, "CSVの取り込み前に何を確認しますか");
  expect(seating.body.status).toBe("answered");
  expect(seating.body.answer.text).toBe(answers.seating);
  expect(quoteOf(citationsOf(seating.body), quotes.seating04)).toBeDefined();
  expect(quoteOf(citationsOf(seating.body), quotes.seating05)).toBeDefined();

  const sampleA = await ask(aoki, "並行確認はいつから始めますか");
  expect(sampleA.body.status).toBe("answered");
  expect(sampleA.body.answer.text).toBe(answers.sampleA);
  expect(quoteOf(citationsOf(sampleA.body), quotes.sample08)).toBeDefined();
  const sampleADoc = quoteOf(citationsOf(sampleA.body), quotes.sampleDoc02);
  expect(sampleADoc).toBeDefined();
  expect(sampleADoc.kind).toBe("referenceDocumentPassage");

  const sampleB = await ask(aoki, "CSV取り込みテストの費用はいくらですか");
  expect(sampleB.body.status).toBe("answered");
  expect(sampleB.body.answer.text).toBe(answers.sampleB);
  expect(quoteOf(citationsOf(sampleB.body), quotes.sample09)).toBeDefined();

  const sampleC = await ask(owner, "領収書紛失とメール請求書の保存で最初に確認することは何ですか");
  expect(sampleC.body.status).toBe("answered");
  expect(sampleC.body.answer.text).toBe(answers.sampleC);
  expect(quoteOf(citationsOf(sampleC.body), quotes.sample01)).toBeDefined();

  const kyoka = await ask(owner, "社員情報のCSVに必要な項目は何ですか");
  expect(kyoka.body.status).toBe("answered");
  expect(kyoka.body.answer.text).toBe(answers.kyoka);
  const kyokaDoc = quoteOf(citationsOf(kyoka.body), quotes.kyoka01);
  expect(kyokaDoc).toBeDefined();
  expect(kyokaDoc.kind).toBe("referenceDocumentPassage");
});

test("9.1-05 §6.5 の答えられない 3 問は noEvidence で回答の本文を返さない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  for (const text of ["勤怠クラウドの割引額はいくらですか", "利用料はいくらですか", "明日の天気はどうですか"]) {
    const asked = await ask(aoki, text);
    expect(asked.status).toBe(201);
    expect(asked.body.status).toBe("noEvidence");
    expect(asked.body.answer).toBeNull();
  }
});

test("9.1-31 根拠の本文は、確認済みの伏せ字済みの発言の本文と一致する", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const asked = await ask(aoki, "CSVの取り込み前に何を確認しますか");
  expect(asked.body.status).toBe("answered");
  const passages = await passagesOf(aoki, consultation.id);
  const consultationCitations = citationsOf(asked.body).filter(
    (citation) => citation.kind === "consultationPassage" && citation.consultationId === consultation.id,
  );
  expect(consultationCitations.length).toBeGreaterThan(0);
  for (const citation of consultationCitations) {
    const passage = passages.items.find((item: { id: string }) => item.id === citation.passageId);
    expect(passage).toBeDefined();
    expect(citation.quote).toBe(passage.maskedText);
    expect(citation.quote).not.toContain("北川");
  }
});

test("9.1-12 確認前の相談の発言は、質問の根拠に入らない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createTranscribedSample(aoki, 1);
  const asked = await ask(aoki, "CSVの取り込み前に何を確認しますか");
  expect(asked.status).toBe(201);
  const fromThisConsultation = citationsOf(asked.body).filter(
    (citation) => citation.consultationId === consultation.id,
  );
  expect(fromThisConsultation.length).toBe(0);
});

test("9.2-40 確認の前の相談（registered）の発言は、質問の根拠に使わない", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const registered = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  expect(registered.status).toBe("registered");
  const asked = await ask(aoki, "CSVの取り込み前に何を確認しますか");
  expect(asked.status).toBe(201);
  expect(citationsOf(asked.body).filter((citation) => citation.consultationId === registered.id).length).toBe(0);
  const detail = await call(aoki, "GET", `/api/consultations/${registered.id}`);
  expect(detail.body.status).toBe("registered");
});

test("9.2-41 根拠のない質問に回答の本文を返さず、根拠のある回答は根拠を 1 件以上持つ", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const nishimura = await signedIn("nishimura");
  const consultation = await createTranscribedSample(aoki, 1);
  await reviewAndConfirm(nishimura, consultation, 1);
  const unanswered = await ask(aoki, "明日の天気はどうですか");
  expect(unanswered.body.status).toBe("noEvidence");
  expect(unanswered.body.answer).toBeNull();
  expect(citationsOf(unanswered.body).length).toBe(0);
  const answered = await ask(aoki, "CSVの取り込み前に何を確認しますか");
  expect(answered.body.status).toBe("answered");
  expect(answered.body.answer).not.toBeNull();
  expect(citationsOf(answered.body).length).toBeGreaterThanOrEqual(1);
});


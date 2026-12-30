import {
  call,
  createTranscribedSample,
  expect,
  passagesOf,
  reviewAndConfirm,
  test,
} from "./support";

test("文字起こし本文を直すと伏せ字を保ち、入力・権限・状態を検証する", async ({ signedIn }) => {
  const recorder = await signedIn("aoki");
  const reviewer = await signedIn("nishimura");
  const viewer = await signedIn("mita");
  const firstConsultation = await createTranscribedSample(recorder, 1);
  const firstPassages = await passagesOf(reviewer, firstConsultation.id);
  const firstPassage = firstPassages.items.find(
    (item: { startMs: number }) => item.startMs === 12000,
  );
  expect(firstPassage.text).toBe("北川様のご担当者との相談は、ご参加の人数をまず確認させてください。");
  const revisedInsideMask = "佐藤様のご担当者との相談は、ご参加の人数をまず確認させてください。";
  const insideResult = await call(
    reviewer,
    "PUT",
    `/api/consultations/${firstConsultation.id}/passages/${firstPassage.id}/text`,
    { text: revisedInsideMask },
  );
  expect(insideResult.status).toBe(200);
  expect(insideResult.body.text).toBe(revisedInsideMask);
  expect(insideResult.body.maskedText).toBe(
    "■■様のご担当者との相談は、ご参加の人数をまず確認させてください。",
  );

  const secondConsultation = await createTranscribedSample(recorder, 1);
  const secondPassages = await passagesOf(reviewer, secondConsultation.id);
  const secondPassage = secondPassages.items.find(
    (item: { startMs: number }) => item.startMs === 12000,
  );
  const revisedBeforeMask = "先ほど、北川様のご担当者との相談は、ご参加の人数をまず確認させてください。";
  const beforeResult = await call(
    reviewer,
    "PUT",
    `/api/consultations/${secondConsultation.id}/passages/${secondPassage.id}/text`,
    { text: revisedBeforeMask },
  );
  expect(beforeResult.status).toBe(200);
  expect(beforeResult.body.text).toBe(revisedBeforeMask);
  expect(beforeResult.body.maskedText).toBe(
    "先ほど、■■様のご担当者との相談は、ご参加の人数をまず確認させてください。",
  );

  const empty = await call(
    reviewer,
    "PUT",
    `/api/consultations/${secondConsultation.id}/passages/${secondPassage.id}/text`,
    { text: "   " },
  );
  expect(empty.status).toBe(400);
  expect(empty.body.error.code).toBe("invalidRequest");
  const tooLong = await call(
    reviewer,
    "PUT",
    `/api/consultations/${secondConsultation.id}/passages/${secondPassage.id}/text`,
    { text: "あ".repeat(1001) },
  );
  expect(tooLong.status).toBe(400);
  expect(tooLong.body.error.code).toBe("invalidRequest");
  const forbidden = await call(
    viewer,
    "PUT",
    `/api/consultations/${secondConsultation.id}/passages/${secondPassage.id}/text`,
    { text: "閲覧者からの変更" },
  );
  expect(forbidden.status).toBe(403);
  expect(forbidden.body.error.code).toBe("forbidden");

  const confirmedConsultation = await createTranscribedSample(recorder, 1);
  const confirmedPassages = await passagesOf(reviewer, confirmedConsultation.id);
  const confirmedPassage = confirmedPassages.items.find(
    (item: { startMs: number }) => item.startMs === 12000,
  );
  await reviewAndConfirm(reviewer, confirmedConsultation, 1);
  const confirmedResult = await call(
    reviewer,
    "PUT",
    `/api/consultations/${confirmedConsultation.id}/passages/${confirmedPassage.id}/text`,
    { text: "確認済み本文は変更できない" },
  );
  expect(confirmedResult.status).toBe(409);
  expect(confirmedResult.body.error.code).toBe("stateConflict");
});

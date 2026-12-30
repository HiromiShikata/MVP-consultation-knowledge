import { randomUUID } from "node:crypto";
import {
  call,
  createConsultation,
  expect,
  orgIdOf,
  participantAt,
  sampleParticipants,
  sampleTitle,
  test,
  userIdOf,
} from "./support";

test("9.1-19 同意を同じ値で再送すると 200、違う値なら 409 consentAlreadyDecided", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  const notice = await call(aoki, "GET", "/api/privacy-notice");
  const participant = participantAt(consultation, 1);
  const path = `/api/consultations/${consultation.id}/participants/${participant.id}/consent`;
  const first = await call(aoki, "PUT", path, { decision: "granted", privacyNoticeVersionId: notice.body.id });
  expect(first.status).toBe(200);
  expect(first.body).toMatchObject({ participantId: participant.id, decision: "granted" });
  const same = await call(aoki, "PUT", path, { decision: "granted", privacyNoticeVersionId: notice.body.id });
  expect(same.status).toBe(200);
  const different = await call(aoki, "PUT", path, { decision: "declined", privacyNoticeVersionId: notice.body.id });
  expect(different.status).toBe(409);
  expect(different.body.error.code).toBe("consentAlreadyDecided");
});

test("9.1-20 説明文の版が最新でない ID で同意すると 409 privacyNoticeChanged", async ({ signedIn }) => {
  const aoki = await signedIn("aoki");
  const consultation = await createConsultation(aoki, {
    title: sampleTitle[1],
    assigneeUserId: userIdOf.aoki(),
    organizationId: orgIdOf.honshaSodan(),
    participantNames: sampleParticipants[1],
  });
  const participant = participantAt(consultation, 1);
  const stale = await call(aoki, "PUT", `/api/consultations/${consultation.id}/participants/${participant.id}/consent`, {
    decision: "granted",
    privacyNoticeVersionId: randomUUID(),
  });
  expect(stale.status).toBe(409);
  expect(stale.body.error.code).toBe("privacyNoticeChanged");
  const detail = await call(aoki, "GET", `/api/consultations/${consultation.id}`);
  expect(detail.body.participants.find((item: { id: string }) => item.id === participant.id).consent.decision).toBe("pending");
});

test("9.1-35 health の aiMode は fixture で、モデルの ID を返す", async ({ request }) => {
  const response = await request.get("/api/health", { failOnStatusCode: false });
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.aiMode).toBe("fixture");
  expect(typeof body.models).toBe("object");
});

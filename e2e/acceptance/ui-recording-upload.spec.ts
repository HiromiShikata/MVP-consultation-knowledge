import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  grantAllConsentsOnScreen,
  openConsultationFromList,
  registerConsultationOnScreen,
  signInThroughLoginScreen,
} from "./ui-support";

const title = "開始時期・勤怠データ移行・価格相談";
const participants = ["顧客 担当A", "顧客 担当B"] as const;
const sampleRate = 16000;

function toneWav(seconds: number): Buffer {
  const samples = sampleRate * seconds;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) {
    wav.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * index) / sampleRate)), 44 + index * 2);
  }
  return wav;
}

test.describe.configure({ mode: "serial" });

test("担当者は音声ファイルを登録でき、音声の再生は確認の担当者に限られる", async ({ browser }) => {
  const { page } = await signInThroughLoginScreen(browser, "aoki");
  await registerConsultationOnScreen(page, {
    title,
    assignee: "青木",
    organization: "本社 / 相談部",
    participants,
  });
  await grantAllConsentsOnScreen(page, participants.length);
  await openConsultationFromList(page, title, "登録");
  await page.getByRole("link", { name: /ファイル/ }).click({ timeout: 3000 });
  const source = process.env.E2E_RECORDING_WAV;
  await page.locator("input[type=file]").setInputFiles({
    name: "consultation.wav",
    mimeType: "audio/wav",
    buffer: source === undefined ? toneWav(65) : readFileSync(source),
  });
  await page.getByRole("button", { name: "登録を完了" }).click({ timeout: 3000 });
  await expect(page.getByText("確認待ち").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("音声は確認の担当者だけが再生できます")).toBeVisible({ timeout: 3000 });
});

test("確認の担当者は、選んだ発言の時点から音声を再生できる", async ({ browser }) => {
  const { page } = await signInThroughLoginScreen(browser, "nishimura");
  await openConsultationFromList(page, title, "確認待ち");
  await page.getByText("小さなお子様が参加する相談では").first().click({ timeout: 3000 });
  await expect(page).toHaveURL(/passage=/, { timeout: 3000 });
  const audio = page.locator("audio");
  await audio.evaluate((element: HTMLAudioElement) => element.play());
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime), { timeout: 5000 })
    .toBeGreaterThan(38.2);
  const state = await audio.evaluate((element: HTMLAudioElement) => ({
    duration: element.duration,
    error: element.error?.code ?? null,
  }));
  expect(state.error).toBeNull();
  expect(state.duration).toBeCloseTo(60, 0);
});

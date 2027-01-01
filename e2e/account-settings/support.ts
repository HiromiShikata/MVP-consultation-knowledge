import { createHmac } from "node:crypto";
import { expect, type Page } from "@playwright/test";

export const tenantSlug = "sample-kintai";
export const seededPassword = process.env.KNOWLEDGE_SEED_PASSWORD ?? "";

const fakeExternalURL = `http://127.0.0.1:${process.env.E2E_FAKE_EXTERNAL_PORT ?? "18812"}`;

type FakeMail = { to: string; subject: string; text: string };

export const latestMailTo = async (email: string): Promise<FakeMail> => {
	const response = await fetch(`${fakeExternalURL}/__mails`);
	const mails = (await response.json()) as FakeMail[];
	const mail = mails.filter((item) => item.to === email).at(-1);
	expect(mail, `a mail was sent to ${email}`).toBeDefined();
	return mail ?? { to: email, subject: "", text: "" };
};

export const passwordResetPath = (mail: FakeMail): string => {
	const link = /https?:\/\/\S+\/password-reset#\S+/.exec(mail.text)?.[0];
	expect(link, "the mail carries the password reset link").toBeDefined();
	const url = new URL(link ?? "");
	return `${url.pathname}${url.hash}`;
};

export const signIn = async (page: Page, email: string, password: string) => {
	await page.goto("/login");
	await page.getByLabel("メールアドレス", { exact: true }).fill(email);
	await page.getByLabel("パスワード", { exact: true }).fill(password);
	await page.getByRole("button", { name: "ログイン", exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/t/${tenantSlug}/home$`));
};

const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const base32Decode = (input: string): Buffer => {
	const bytes: number[] = [];
	let buffer = 0;
	let bits = 0;
	for (const character of input.replace(/[\s=]/g, "").toUpperCase()) {
		const value = base32Alphabet.indexOf(character);
		if (value < 0) continue;
		buffer = ((buffer << 5) | value) & 0xffff;
		bits += 5;
		if (bits >= 8) {
			bytes.push((buffer >>> (bits - 8)) & 0xff);
			bits -= 8;
		}
	}
	return Buffer.from(bytes);
};

export const totpCode = (secret: string, atMilliseconds = Date.now()): string => {
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(atMilliseconds / 30000)));
	const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest();
	const offset = digest[digest.length - 1] & 0x0f;
	const binary =
		((digest[offset] & 0x7f) << 24) |
		(digest[offset + 1] << 16) |
		(digest[offset + 2] << 8) |
		digest[offset + 3];
	return String(binary % 1000000).padStart(6, "0");
};

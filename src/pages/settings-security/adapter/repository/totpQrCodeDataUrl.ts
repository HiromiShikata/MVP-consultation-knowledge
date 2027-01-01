import { toDataURL } from "qrcode";

/** Draws the TOTP setup URI as a PNG data URL inside the browser, so the secret never leaves the page. */
export function toTotpQrCodeDataUrl(otpAuthUri: string): Promise<string> {
	return toDataURL(otpAuthUri);
}

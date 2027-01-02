import { describe, expect, it } from "vitest";
import { toTotpQrCodeDataUrl } from "./totpQrCodeDataUrl";

describe("toTotpQrCodeDataUrl", () => {
	it("renders the TOTP URI as a PNG data URL without any network call", async () => {
		const dataUrl = await toTotpQrCodeDataUrl(
			"otpauth://totp/Knowledge:user@example.test?secret=ABCDEFGHIJKLMNOP",
		);
		expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
		expect(dataUrl.length).toBeGreaterThan("data:image/png;base64,".length);
	});
});

import { describe, expect, it } from "vitest";
import { parseAppRoute, routeGateOf } from "./appRoute";

const on = { paidSignUpEnabled: true, passwordResetEnabled: true };
const off = { paidSignUpEnabled: false, passwordResetEnabled: false };
const resetOnly = { paidSignUpEnabled: false, passwordResetEnabled: true };
const paidOnly = { paidSignUpEnabled: true, passwordResetEnabled: false };

describe("parseAppRoute: paid and security screens", () => {
	it.each([
		["/t/kakuu/settings/billing", "settingsBilling"],
		["/t/kakuu/settings/data-export", "settingsDataExport"],
		["/t/kakuu/settings/security", "settingsSecurity"],
		["/t/kakuu/settings/usage", "settingsUsage"],
		["/password-reset", "passwordReset"],
	])("%s is the %s screen", (pathname, screen) => {
		expect(parseAppRoute(pathname, "").screen).toBe(screen);
	});
});

describe("routeGateOf", () => {
	it.each([
		{ path: "/t/kakuu/settings/billing", flags: null, gate: "loading" },
		{ path: "/t/kakuu/settings/billing", flags: off, gate: "notFound" },
		{ path: "/t/kakuu/settings/billing", flags: on, gate: "show" },
		{ path: "/t/kakuu/settings/data-export", flags: off, gate: "notFound" },
		{ path: "/t/kakuu/settings/data-export", flags: on, gate: "show" },
		{ path: "/t/kakuu/settings/usage", flags: off, gate: "notFound" },
		{ path: "/t/kakuu/settings/sso", flags: off, gate: "notFound" },
		{ path: "/t/kakuu/settings/sso", flags: on, gate: "show" },
		{ path: "/t/kakuu/settings/security", flags: null, gate: "loading" },
		{ path: "/t/kakuu/settings/security", flags: off, gate: "notFound" },
		{ path: "/t/kakuu/settings/security", flags: resetOnly, gate: "show" },
		{ path: "/password-reset", flags: off, gate: "notFound" },
		{ path: "/password-reset", flags: resetOnly, gate: "show" },
		{ path: "/password-reset", flags: paidOnly, gate: "notFound" },
		{ path: "/password-reset", flags: null, gate: "loading" },
		{ path: "/t/kakuu/home", flags: null, gate: "show" },
	])("$path with flags $flags is $gate", ({ path, flags, gate }) => {
		expect(routeGateOf(parseAppRoute(path, ""), flags)).toBe(gate);
	});
});

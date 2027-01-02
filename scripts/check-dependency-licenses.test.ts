import { describe, expect, it } from "vitest";
import {
	classifyDependencies,
	dependencyEntriesOf,
	isPermissiveLicense,
} from "./check-dependency-licenses.mjs";

describe("isPermissiveLicense", () => {
	it("accepts permissive licenses and an OR choice that includes one", () => {
		expect(isPermissiveLicense("MIT")).toBe(true);
		expect(isPermissiveLicense("MIT OR Apache-2.0")).toBe(true);
		expect(isPermissiveLicense("(BSD-2-Clause OR MIT OR Apache-2.0)")).toBe(
			true,
		);
	});

	it("rejects copyleft, an AND with copyleft, and a missing license", () => {
		expect(isPermissiveLicense("LGPL-3.0-or-later")).toBe(false);
		expect(isPermissiveLicense("Apache-2.0 AND LGPL-3.0-or-later")).toBe(false);
		expect(isPermissiveLicense("MPL-2.0")).toBe(false);
		expect(isPermissiveLicense(null)).toBe(false);
	});
});

describe("classifyDependencies", () => {
	it("separates shipped copyleft from development-only copyleft", () => {
		const result = classifyDependencies([
			{ path: "node_modules/a", dev: false, license: "MIT" },
			{ path: "node_modules/b", dev: false, license: "MPL-2.0" },
			{ path: "node_modules/c", dev: true, license: "LGPL-3.0-or-later" },
		]);
		expect(result.production.map((entry) => entry.path)).toEqual([
			"node_modules/b",
		]);
		expect(result.developmentOnly.map((entry) => entry.path)).toEqual([
			"node_modules/c",
		]);
	});
});

describe("dependencyEntriesOf", () => {
	it("skips the root package and reads the dev flag and the license", () => {
		const entries = dependencyEntriesOf({
			packages: {
				"": {},
				"node_modules/x": { dev: true, license: "ISC" },
				"node_modules/y": {},
			},
		});
		expect(entries).toEqual([
			{ path: "node_modules/x", dev: true, license: "ISC" },
			{ path: "node_modules/y", dev: false, license: null },
		]);
	});
});

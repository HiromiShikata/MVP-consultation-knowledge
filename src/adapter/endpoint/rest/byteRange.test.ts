import { describe, expect, it } from "vitest";
import { byteRangeOf } from "./byteRange";

describe("byteRangeOf", () => {
	it.each([
		{ header: undefined, expected: { kind: "whole" } },
		{ header: "seconds=1-2", expected: { kind: "whole" } },
		{ header: "bytes=-", expected: { kind: "whole" } },
		{ header: "bytes=0-1,4-5", expected: { kind: "whole" } },
		{ header: "bytes=5-2", expected: { kind: "whole" } },
		{ header: "bytes=0-", expected: { kind: "part", start: 0, end: 99 } },
		{ header: "bytes=40-", expected: { kind: "part", start: 40, end: 99 } },
		{ header: "bytes=40-49", expected: { kind: "part", start: 40, end: 49 } },
		{ header: "bytes=90-500", expected: { kind: "part", start: 90, end: 99 } },
		{ header: "bytes=-10", expected: { kind: "part", start: 90, end: 99 } },
		{ header: "bytes=-500", expected: { kind: "part", start: 0, end: 99 } },
		{ header: "bytes=100-", expected: { kind: "unsatisfiable" } },
		{ header: "bytes=-0", expected: { kind: "unsatisfiable" } },
	])("reads $header of 100 bytes", ({ header, expected }) => {
		expect(byteRangeOf(header, 100)).toEqual(expected);
	});
});

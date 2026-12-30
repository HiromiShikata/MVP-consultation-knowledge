export type ByteRange =
	| { kind: "whole" }
	| { kind: "part"; start: number; end: number }
	| { kind: "unsatisfiable" };

export function byteRangeOf(
	rangeHeader: string | undefined,
	totalBytes: number,
): ByteRange {
	const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader ?? "");
	const [, first = "", last = ""] = match ?? [];
	if (first === "" && last === "") return { kind: "whole" };
	if (first === "") {
		const suffixBytes = Number(last);
		return suffixBytes === 0 || totalBytes === 0
			? { kind: "unsatisfiable" }
			: {
					kind: "part",
					start: Math.max(0, totalBytes - suffixBytes),
					end: totalBytes - 1,
				};
	}
	const start = Number(first);
	if (last !== "" && Number(last) < start) return { kind: "whole" };
	if (start >= totalBytes) return { kind: "unsatisfiable" };
	return {
		kind: "part",
		start,
		end: last === "" ? totalBytes - 1 : Math.min(Number(last), totalBytes - 1),
	};
}

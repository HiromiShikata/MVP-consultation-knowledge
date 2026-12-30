const SAMPLE_COMPANY_NAMES = ["勤怠サービス（見本）"];

const COMPANY_NAME_SHAPE =
	/[^\s"\\,、。]{1,30}(?:株式会社|有限会社|合同会社|組織|工業|商事)/g;

export function findForbiddenCompanyNames(
	body: string,
	forbiddenTermList: string | undefined,
): string[] {
	const listed = (forbiddenTermList ?? "")
		.split(/[\n,]/)
		.map((term) => term.trim())
		.filter((term) => term.length > 0);
	if (listed.length > 0) return listed.filter((term) => body.includes(term));
	const shaped = body.match(COMPANY_NAME_SHAPE) ?? [];
	return [...new Set(shaped)].filter(
		(name) => !SAMPLE_COMPANY_NAMES.some((sample) => name.includes(sample)),
	);
}

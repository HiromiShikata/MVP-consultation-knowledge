export function experienceYearsAt(
	experienceStartYear: number | null,
	atIso: string,
): number | null {
	if (
		experienceStartYear === null ||
		!Number.isInteger(experienceStartYear) ||
		experienceStartYear < 1
	)
		return null;
	const year = new Date(atIso).getUTCFullYear();
	if (!Number.isFinite(year) || experienceStartYear > year) return null;
	return year - experienceStartYear;
}

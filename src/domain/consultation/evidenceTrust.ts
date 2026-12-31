export type EvidenceTrustSource =
	| {
			kind: "statement";
			experienceYears: number | null;
			speakerUserId: string | null;
			confirmedByUserId: string | null;
	  }
	| {
			kind: "document";
			isCurrentVersion: boolean | null;
			isOfficial: boolean | null;
	  };

export type EvidenceTrust = {
	level: "high" | "medium" | "low";
	reason: string;
};

export const DEFAULT_MINIMUM_EXPERIENCE_YEARS = 3;

export function evidenceTrustAssess(
	evidence: EvidenceTrustSource,
	minimumExperienceYears = DEFAULT_MINIMUM_EXPERIENCE_YEARS,
): EvidenceTrust {
	if (evidence.kind === "document") {
		if (evidence.isCurrentVersion === false) {
			return { level: "medium", reason: "新しい版あり" };
		}
		return evidence.isCurrentVersion === true && evidence.isOfficial === true
			? { level: "high", reason: "現行版の公式資料" }
			: { level: "low", reason: "公式資料と確認できず" };
	}
	if (evidence.experienceYears === null) {
		return { level: "low", reason: "経験年数の記録なし" };
	}
	if (evidence.experienceYears < minimumExperienceYears) {
		return { level: "low", reason: "経験年数が基準未満の社員の発言" };
	}
	if (
		evidence.speakerUserId !== null &&
		evidence.confirmedByUserId !== null &&
		evidence.speakerUserId !== evidence.confirmedByUserId
	) {
		return {
			level: "high",
			reason: "経験年数が基準以上の社員の発言。別の社員が確認済み",
		};
	}
	return {
		level: "medium",
		reason: "経験年数が基準以上の社員の発言。別の社員による確認は未了",
	};
}

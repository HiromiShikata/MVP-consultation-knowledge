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
			return { level: "medium", reason: "新しい版があります。" };
		}
		return evidence.isCurrentVersion === true && evidence.isOfficial === true
			? { level: "high", reason: "現在の版の公式資料です。" }
			: { level: "low", reason: "公式資料であることを確認できません。" };
	}
	if (evidence.experienceYears === null) {
		return { level: "low", reason: "経験年数の記録がありません。" };
	}
	if (evidence.experienceYears < minimumExperienceYears) {
		return { level: "low", reason: "経験年数が基準に満たない発言です。" };
	}
	if (
		evidence.speakerUserId !== null &&
		evidence.confirmedByUserId !== null &&
		evidence.speakerUserId !== evidence.confirmedByUserId
	) {
		return {
			level: "high",
			reason: "経験のある人の発言を別の人が確認しています。",
		};
	}
	return {
		level: "medium",
		reason: "経験のある人の発言を別の人は確認していません。",
	};
}

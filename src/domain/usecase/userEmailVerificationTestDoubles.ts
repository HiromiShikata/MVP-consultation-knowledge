import type { UserEmailVerification } from "../entity/UserEmailVerification";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";

export class InMemoryUserEmailVerificationRepository
	implements UserEmailVerificationRepository
{
	constructor(
		readonly rows: UserEmailVerification[] = [],
		private readonly failingEmails: string[] = [],
	) {}
	async findLatestByEmail(email: string) {
		const matches = this.rows
			.filter((row) => row.email.toLowerCase() === email.toLowerCase())
			.sort((a, b) => b.lastSentAtIso.localeCompare(a.lastSentAtIso));
		return matches[0] ?? null;
	}
	async save(verification: UserEmailVerification) {
		const index = this.rows.findIndex((row) => row.id === verification.id);
		if (index === -1) this.rows.push(verification);
		else this.rows[index] = verification;
	}
	async markUsed(id: string, usedAtIso: string) {
		const index = this.rows.findIndex((row) => row.id === id);
		const row = this.rows[index];
		if (!row || row.usedAtIso !== null) return false;
		this.rows[index] = { ...row, usedAtIso };
		return true;
	}
	async recordFailedAttempt(id: string, maxFailedAttemptCount: number) {
		const index = this.rows.findIndex((row) => row.id === id);
		const row = this.rows[index];
		if (
			!row ||
			row.usedAtIso !== null ||
			row.failedAttemptCount >= maxFailedAttemptCount
		)
			return null;
		const failedAttemptCount = row.failedAttemptCount + 1;
		this.rows[index] = { ...row, failedAttemptCount };
		return failedAttemptCount;
	}
	async deleteByEmails(emails: string[]) {
		const wanted = new Set(emails.map((email) => email.toLowerCase()));
		const failing = this.failingEmails.map((email) => email.toLowerCase());
		for (const email of wanted)
			if (failing.includes(email))
				throw new Error(`delete failed for ${email}`);
		this.rows.splice(
			0,
			this.rows.length,
			...this.rows.filter((row) => !wanted.has(row.email.toLowerCase())),
		);
	}
	async deleteExpiredWithoutSignUpBefore(cutoffIso: string) {
		this.rows.splice(
			0,
			this.rows.length,
			...this.rows.filter(
				(row) => !(row.signedUpAtIso === null && row.expiresAtIso <= cutoffIso),
			),
		);
	}
}

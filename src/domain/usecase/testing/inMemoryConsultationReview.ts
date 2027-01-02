import type {
	Consultation,
	ConsultationParticipant,
	ConsultationPassage,
	ConsultationPassageMask,
	ConsultationRecording,
	ConsultationSummary,
	MaskDecision,
	SpeakerRef,
} from "../../consultation/types";
import type {
	ConsultationFailureCode,
	ConsultationStatus,
} from "../../consultation/types";

export class InMemoryConsultations {
	readonly rows = new Map<string, Consultation>();
	readonly statusUpdates: Array<{
		status: ConsultationStatus;
		failureCode: ConsultationFailureCode | null;
	}> = [];
	constructor(rows: Consultation[]) {
		for (const row of rows) this.rows.set(row.id, row);
	}
	async findById(tenantId: string, id: string) {
		const row = this.rows.get(id);
		return row && row.tenantId === tenantId ? row : null;
	}
	async updateStatus(
		_tenantId: string,
		id: string,
		patch: Partial<
			Pick<
				Consultation,
				"status" | "failureCode" | "confirmedAt" | "confirmedByUserId"
			>
		>,
	) {
		const row = this.rows.get(id);
		if (!row) throw new Error(`missing consultation ${id}`);
		if (patch.status !== undefined)
			this.statusUpdates.push({
				status: patch.status,
				failureCode: patch.failureCode ?? null,
			});
		this.rows.set(id, { ...row, ...patch });
	}
}

export class InMemoryRecordings {
	readonly updates: ConsultationRecording[] = [];
	constructor(public active: ConsultationRecording | null) {}
	async findActive(_consultationId: string) {
		return this.active;
	}
	async update(row: ConsultationRecording) {
		this.updates.push(row);
		this.active = row;
	}
}

export class InMemoryPassages {
	readonly rows = new Map<string, ConsultationPassage>();
	readonly textAndMaskUpdates: Array<{
		passageId: string;
		text: string;
		maskedText: string;
		masks: ConsultationPassageMask[];
		removedMaskIds: string[];
	}> = [];
	readonly updatedMaskedText: Array<{ passageId: string; maskedText: string }> =
		[];
	readonly updatedSpeakers: Array<{
		passageId: string;
		speaker: SpeakerRef | null;
	}> = [];
	readonly updatedNotes: Array<{ passageId: string; note: string | null }> = [];
	constructor(rows: ConsultationPassage[]) {
		for (const row of rows) this.rows.set(row.id, row);
	}
	async listByConsultation(
		consultationId: string,
		limit: number,
		offset: number,
	) {
		const all = [...this.rows.values()].filter(
			(row) => row.consultationId === consultationId,
		);
		return { items: all.slice(offset, offset + limit), total: all.length };
	}
	async findById(consultationId: string, passageId: string) {
		const row = this.rows.get(passageId);
		return row && row.consultationId === consultationId ? row : null;
	}
	async updateSpeaker(passageId: string, speaker: SpeakerRef | null) {
		this.updatedSpeakers.push({ passageId, speaker });
		this.patch(passageId, { speaker });
	}
	async updateAddressee(
		passageId: string,
		userId: string | null,
		participantId: string | null = null,
	) {
		this.patch(passageId, {
			addresseeUserId: userId,
			addresseeParticipantId: participantId,
		});
	}
	async updateExpertNote(passageId: string, note: string | null) {
		this.updatedNotes.push({ passageId, note });
		this.patch(passageId, { expertNote: note });
	}
	async updateMaskedText(passageId: string, maskedText: string) {
		this.updatedMaskedText.push({ passageId, maskedText });
		this.patch(passageId, { maskedText });
	}
	async compareAndSetMaskedText(
		passageId: string,
		expectedMaskedText: string,
		maskedText: string,
	) {
		const row = this.rows.get(passageId);
		if (!row) throw new Error(`missing passage ${passageId}`);
		if (row.maskedText !== expectedMaskedText) return false;
		this.updatedMaskedText.push({ passageId, maskedText });
		this.patch(passageId, { maskedText });
		return true;
	}
	async updateTextAndMasks(
		passageId: string,
		text: string,
		maskedText: string,
		masks: ConsultationPassageMask[],
		removedMaskIds: string[],
	) {
		this.textAndMaskUpdates.push({
			passageId,
			text,
			maskedText,
			masks,
			removedMaskIds,
		});
		this.patch(passageId, { text, maskedText });
	}
	private patch(passageId: string, patch: Partial<ConsultationPassage>) {
		const row = this.rows.get(passageId);
		if (!row) throw new Error(`missing passage ${passageId}`);
		this.rows.set(passageId, { ...row, ...patch });
	}
}

export class InMemoryMasks {
	readonly rows = new Map<string, ConsultationPassageMask>();
	constructor(rows: ConsultationPassageMask[]) {
		for (const row of rows) this.rows.set(row.id, row);
	}
	async listByConsultation(_consultationId: string) {
		return [...this.rows.values()];
	}
	async findById(_consultationId: string, maskId: string) {
		return this.rows.get(maskId) ?? null;
	}
	async insertMany(rows: ConsultationPassageMask[]) {
		for (const row of rows) this.rows.set(row.id, row);
	}
	async updateDecision(maskId: string, decision: MaskDecision) {
		const row = this.rows.get(maskId);
		if (!row) throw new Error(`missing mask ${maskId}`);
		this.rows.set(maskId, { ...row, decision });
	}
}

export class InMemorySummaries {
	row: ConsultationSummary | null;
	upserts = 0;
	constructor(row: ConsultationSummary | null) {
		this.row = row;
	}
	async find(_consultationId: string) {
		return this.row;
	}
	async upsert(row: ConsultationSummary) {
		this.upserts += 1;
		this.row = row;
	}
}

export class InMemoryParticipants {
	constructor(readonly rows: ConsultationParticipant[]) {}
	async listByConsultation(_consultationId: string) {
		return this.rows;
	}
	async findById(_consultationId: string, participantId: string) {
		return this.rows.find((row) => row.id === participantId) ?? null;
	}
}

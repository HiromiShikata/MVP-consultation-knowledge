import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { splitWavIntoChunks } from "./sample-recording-chunks.mjs";

const BASE_URL = process.env.LOCAL_BASE_URL ?? "http://127.0.0.1:8787";
const PASSWORD = process.env.SAMPLE_PASSWORD_FILE
	? readFileSync(process.env.SAMPLE_PASSWORD_FILE, "utf8").replace(/\r?\n$/, "")
	: process.env.KNOWLEDGE_SEED_PASSWORD;
const KEEP = process.env.SAMPLE_KEEP === "1";
const PERSIST_TO = process.env.KNOWLEDGE_PERSIST_TO;
const SAMPLE_RECORDING_DIR = process.env.SAMPLE_RECORDING_DIR;
const DATABASE_NAME = "knowledge-foundation";
const CHUNK_DATA_BYTES = 1920000;

if (!PASSWORD)
	throw new Error(
		"SAMPLE_PASSWORD_FILE or KNOWLEDGE_SEED_PASSWORD is required.",
	);

const ids = {
	organizationHeadConsult: "organization-head-consult",
	organizationWestConsult: "organization-west-consult",
	organizationHead: "organization-head",
	organizationIsolated: "organization-isolated",
	userAoki: "user-aoki",
	userNishimura: "user-nishimura",
	userOsawa: "user-osawa",
	userOwner: "user-owner",
	userIsolated: "user-isolated-reviewer",
};

const accounts = {
	aoki: "aoki@example.com",
	nishimura: "nishimura@example.com",
	osawa: "osawa@example.com",
	owner: process.env.SAMPLE_USER ?? "owner@example.com",
	otherUser: "other@example.com",
};

const sampleData = JSON.parse(
	readFileSync(new URL("./sample.json", import.meta.url), "utf8"),
);
const staffAssignments = ["aoki", "nishimura", "osawa"];
const summariesByScript = new Map(
	sampleData.consultation_summaries.map((summary) => [summary.script, summary]),
);
const samples = sampleData.scripts.map((script, index) => {
	const summary = summariesByScript.get(script.id);
	const staffName = sampleData.people.find((person) =>
		script.turns.some((turn) => turn.speaker === person.name),
	)?.name;
	const customerName = script.turns.find(
		(turn) => turn.speaker !== staffName,
	)?.speaker;
	return {
		title: script.title,
		recordingFile: `${script.id}.wav`,
		durationMs: script.duration_ms,
		scheduledAt: `${script.date}T10:00:00.000Z`,
		assignee: staffAssignments[index],
		organizationId:
			index === 1 ? ids.organizationWestConsult : ids.organizationHeadConsult,
		participants: [customerName],
		chunks: Math.ceil(script.duration_ms / 60000),
		liveSource: index === 0,
		summary: {
			desireText: summary.request,
			decisionText: summary.judgment,
			decisionReasonText: summary.reason,
			nextActionText: summary.next,
		},
	};
});

const referenceDocuments = sampleData.documents.map((document, index) => ({
	name: document.title,
	kind: index === 0 ? "internalPolicy" : "officialPage",
	version: document.version,
	issuingDepartment: document.issuing_department,
	lastUpdatedAt: document.last_updated,
	url: document.url ?? null,
	organizationId: ids.organizationHead,
	sharedToChildOrganizations: true,
	text: document.sections
		.map((section) => `# ${section.heading}\n${section.body}`)
		.join("\n\n"),
}));

const sampleUserIds = new Map([
	["相沢 直人", "user-aoki"],
	["水野 里奈", "user-nishimura"],
	["小野寺 透", "user-osawa"],
	["村瀬 彩", "user-mita"],
	["宮本 亮", "user-miyamoto"],
	["石井 由佳", "user-ishii"],
]);
const EXPECTED_SPEAKERS = new Map(
	sampleData.scripts.map((script) => {
		const staffName = sampleData.people.find((person) =>
			script.turns.some((turn) => turn.speaker === person.name),
		)?.name;
		const participants = [
			...new Set(
				script.turns
					.map((turn) => turn.speaker)
					.filter((speaker) => speaker !== staffName),
			),
		];
		return [
			script.title,
			script.turns.map((turn) => [
				turn.text,
				sampleUserIds.get(turn.speaker) ??
					`P${participants.indexOf(turn.speaker) + 1}`,
			]),
		];
	}),
);
const results = [];
const check = (name, condition, detail = "") => {
	results.push({ name, ok: Boolean(condition) });
	console.log(
		`${condition ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`,
	);
};

const login = async (email) => {
	const response = await fetch(`${BASE_URL}/api/login`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email, password: PASSWORD }),
	});
	if (response.status !== 200)
		throw new Error(`login ${email}: ${response.status}`);
	const cookie = response.headers.getSetCookie()[0].split(";")[0];
	return { email, cookie };
};

const call = async (session, method, path, options = {}) => {
	const headers = { cookie: session.cookie, ...(options.headers ?? {}) };
	let body;
	if (options.json !== undefined) {
		headers["content-type"] = "application/json";
		body = JSON.stringify(options.json);
	} else if (options.body !== undefined) {
		body = options.body;
	}
	const response = await fetch(`${BASE_URL}${path}`, { method, headers, body });
	const buffer = Buffer.from(await response.arrayBuffer());
	const contentType = response.headers.get("content-type") ?? "";
	let json = null;
	if (contentType.includes("application/json") && buffer.length > 0)
		json = JSON.parse(buffer.toString("utf8"));
	return { status: response.status, json, buffer, contentType };
};

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

const wavChunk = (dataBytes = CHUNK_DATA_BYTES) => {
	const header = Buffer.alloc(44);
	header.write("RIFF", 0);
	header.writeUInt32LE(36 + dataBytes, 4);
	header.write("WAVE", 8);
	header.write("fmt ", 12);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(16000, 24);
	header.writeUInt32LE(32000, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36);
	header.writeUInt32LE(dataBytes, 40);
	return Buffer.concat([header, Buffer.alloc(dataBytes)]);
};

const jpeg = (sequence) =>
	readFileSync(
		new URL(
			sequence === 1
				? "./sample-screen-capture-2.jpg"
				: "./sample-screen-capture.jpg",
			import.meta.url,
		),
	);

const sampleChunkBodies = (sample) => {
	const silent = () =>
		Array.from({ length: sample.chunks }, (_, index) => {
			const ms = Math.min(60000, sample.durationMs - index * 60000);
			return wavChunk(Math.round((ms * 32) / 2) * 2);
		});
	if (SAMPLE_RECORDING_DIR === undefined) return silent();
	let recording;
	try {
		recording = readFileSync(join(SAMPLE_RECORDING_DIR, sample.recordingFile));
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
		console.warn(`${sample.recordingFile} is missing: using silence.`);
		return silent();
	}
	const chunks = splitWavIntoChunks(recording);
	if (chunks.length !== sample.chunks)
		throw new Error(
			`${sample.recordingFile} makes ${chunks.length} chunks, not ${sample.chunks}`,
		);
	const pcmBytes = chunks.reduce(
		(total, chunk) => total + chunk.length - 44,
		0,
	);
	if (Math.abs(pcmBytes / 32 - sample.durationMs) > 1)
		throw new Error(
			`${sample.recordingFile} duration does not match the sample script`,
		);
	return chunks;
};

const privacyNoticeVersionId = async (session) => {
	const notice = await call(session, "GET", "/api/privacy-notice");
	return notice.json.id;
};

const createConsultation = async (session, input) =>
	call(session, "POST", "/api/consultations", {
		json: {
			title: input.title,
			scheduledAt: input.scheduledAt ?? null,
			assigneeUserId: input.assigneeUserId,
			organizationId: input.organizationId,
			referenceDocumentIds: input.referenceDocumentIds ?? [],
			participants: input.participants.map((displayName) => ({ displayName })),
		},
	});

const recordConsultation = async (
	recorder,
	consultation,
	source,
	chunkBodies,
) => {
	const consultationId = consultation.id;
	for (const participant of consultation.participants) {
		const response = await call(
			recorder,
			"PUT",
			`/api/consultations/${consultationId}/participants/${participant.id}/consent`,
			{
				json: {
					decision: "granted",
					privacyNoticeVersionId: await privacyNoticeVersionId(recorder),
				},
			},
		);
		if (response.status !== 200) throw new Error(`consent: ${response.status}`);
	}
	const recordingId = randomUUID();
	const started = await call(
		recorder,
		"PUT",
		`/api/consultations/${consultationId}/recordings/${recordingId}`,
		{
			json:
				source === "live"
					? { source: "live", startedAt: new Date().toISOString() }
					: { source: "upload" },
		},
	);
	if (started.status !== 201)
		throw new Error(`start recording: ${started.status}`);
	for (let sequence = 1; sequence <= chunkBodies.length; sequence += 1) {
		const body = chunkBodies[sequence - 1];
		const chunk = await call(
			recorder,
			"PUT",
			`/api/consultations/${consultationId}/recordings/${recordingId}/audio-chunks/${sequence}`,
			{
				headers: {
					"content-type": "audio/wav",
					"x-chunk-sha256": sha256(body),
				},
				body,
			},
		);
		if (chunk.status !== 201)
			throw new Error(`chunk ${sequence}: ${chunk.status}`);
	}
	if (source === "live") {
		for (const [sequence, offsetMs] of [
			[1, sampleData.scripts[0].timing_ms[4]],
			[2, sampleData.scripts[0].timing_ms[12]],
		]) {
			const body = jpeg(sequence);
			const capture = await call(
				recorder,
				"PUT",
				`/api/consultations/${consultationId}/recordings/${recordingId}/screen-captures/${sequence}`,
				{
					headers: {
						"content-type": "image/jpeg",
						"x-offset-ms": String(offsetMs),
						"x-chunk-sha256": sha256(body),
					},
					body,
				},
			);
			if (capture.status !== 201)
				throw new Error(`capture ${sequence}: ${capture.status}`);
		}
	}
	const finished = await call(
		recorder,
		"POST",
		`/api/consultations/${consultationId}/recordings/${recordingId}/finish`,
		{
			json:
				source === "live"
					? { endedAt: new Date(Date.now() + 1000).toISOString() }
					: {},
		},
	);
	if (finished.status !== 200) throw new Error(`finish: ${finished.status}`);
	return recordingId;
};

const transcribeUntilDone = async (session, consultationId) => {
	let last = null;
	for (let attempt = 0; attempt < 6; attempt += 1) {
		last = await call(
			session,
			"POST",
			`/api/consultations/${consultationId}/transcription-steps`,
			{ json: {} },
		);
		if (last.status !== 200)
			throw new Error(`transcription step: ${last.status}`);
		if (last.json.status === "awaitingReview" || last.json.status === "failed")
			break;
	}
	return last.json;
};

const speakerOfRole = (consultation, sample, _staffUserId, role) => {
	if (role.startsWith("user-")) return { kind: "staff", userId: role };
	const displayName = sample.participants[Number(role.slice(1)) - 1];
	const participant = consultation.participants.find(
		(item) => item.displayName === displayName,
	);
	if (!participant) throw new Error(`no participant for ${role}`);
	return { kind: "participant", participantId: participant.id };
};

const checkSpeakersMatchExpected = async (
	reviewer,
	consultation,
	sample,
	staffUserId,
) => {
	const expected = EXPECTED_SPEAKERS.get(sample.title) ?? [];
	const after = await call(
		reviewer,
		"GET",
		`/api/consultations/${consultation.id}/passages?limit=100&offset=0`,
	);
	const mismatches = after.json.items.flatMap((passage) => {
		const entry = expected.find(([text]) => text === passage.text);
		if (!entry) return [`seq ${passage.sequence} not in sample.json`];
		const want = speakerOfRole(consultation, sample, staffUserId, entry[1]);
		const got = passage.speaker;
		const wantId = want.kind === "staff" ? want.userId : want.participantId;
		const same = got !== null && got.kind === want.kind && got.id === wantId;
		return same ? [] : [`seq ${passage.sequence} ${entry[1]}`];
	});
	check(
		`sample.json speakers match every passage of ${sample.title}`,
		after.status === 200 &&
			after.json.items.length === expected.length &&
			mismatches.length === 0,
		`passages ${after.json.items.length}/${expected.length}; mismatches: ${mismatches.join(", ") || "none"}`,
	);
};

const reviewAndConfirm = async (
	reviewer,
	consultation,
	sample,
	staffUserId,
	confirmer = reviewer,
) => {
	const passages = await call(
		reviewer,
		"GET",
		`/api/consultations/${consultation.id}/passages?limit=100&offset=0`,
	);
	const expected = EXPECTED_SPEAKERS.get(sample.title) ?? [];
	for (const passage of passages.json.items) {
		const entry = expected.find(([text]) => text === passage.text);
		if (!entry)
			throw new Error(`passage ${passage.sequence} is not in sample.json`);
		const speaker = speakerOfRole(consultation, sample, staffUserId, entry[1]);
		const set = await call(
			reviewer,
			"PUT",
			`/api/consultations/${consultation.id}/passages/${passage.id}/speaker`,
			{ json: { speaker } },
		);
		if (set.status !== 200)
			throw new Error(`speaker ${passage.sequence}: ${set.status}`);
		const turn = sampleData.scripts
			.find((script) => script.title === sample.title)
			?.turns.find((item) => item.text === passage.text);
		const addresseeUserId = sampleUserIds.get(turn?.to) ?? null;
		const addresseeParticipantId = addresseeUserId
			? null
			: (consultation.participants.find((p) => p.displayName === turn?.to)
					?.id ?? null);
		if (addresseeUserId || addresseeParticipantId) {
			const addressee = await call(
				reviewer,
				"PUT",
				`/api/consultations/${consultation.id}/passages/${passage.id}/addressee`,
				{ json: { addresseeUserId, addresseeParticipantId } },
			);
			if (addressee.status !== 200)
				throw new Error(`addressee ${passage.sequence}: ${addressee.status}`);
		}
	}
	await checkSpeakersMatchExpected(reviewer, consultation, sample, staffUserId);
	const masks = await call(
		reviewer,
		"GET",
		`/api/consultations/${consultation.id}/masks`,
	);
	const firstMask = masks.json.items[0];
	if (firstMask) {
		const rejected = await call(
			reviewer,
			"PUT",
			`/api/consultations/${consultation.id}/masks/${firstMask.id}/decision`,
			{ json: { decision: "rejected" } },
		);
		if (rejected.status !== 200)
			throw new Error(`mask reject: ${rejected.status}`);
		const accepted = await call(
			reviewer,
			"PUT",
			`/api/consultations/${consultation.id}/masks/${firstMask.id}/decision`,
			{ json: { decision: "accepted" } },
		);
		if (accepted.status !== 200)
			throw new Error(`mask accept: ${accepted.status}`);
	}

	const summary = await call(
		reviewer,
		"PUT",
		`/api/consultations/${consultation.id}/summary`,
		{ json: sample.summary },
	);
	if (summary.status !== 200) throw new Error(`summary: ${summary.status}`);
	if (sample.awaitingReviewOnly)
		return call(reviewer, "GET", `/api/consultations/${consultation.id}`);
	const confirmed = await call(
		confirmer,
		"PUT",
		`/api/consultations/${consultation.id}/status`,
		{
			json: { target: "confirmed" },
		},
	);
	return confirmed;
};

const runWrangler = (args) =>
	execFileSync(
		"npx",
		[
			"wrangler",
			"--config",
			"wrangler.local.toml",
			"d1",
			"execute",
			DATABASE_NAME,
			"--local",
			...(PERSIST_TO ? ["--persist-to", PERSIST_TO] : []),
			...args,
		],
		{
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
			env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
		},
	);

const main = async () => {
	if (SAMPLE_RECORDING_DIR === undefined)
		console.warn(
			"SAMPLE_RECORDING_DIR is not set: the sample recordings are silent.",
		);
	const health = await call({ cookie: "" }, "GET", "/api/health");
	if (health.status !== 200 || health.json?.aiMode !== "fixture")
		throw new Error(
			"The target must be in fixture AI mode before inserting the sample.",
		);
	check(
		"E0 health reports the AI mode",
		health.status === 200 && health.json.aiMode === "fixture",
		`status ${health.status}`,
	);

	const aoki = await login(accounts.aoki);
	const nishimura = await login(accounts.nishimura);
	const osawa = await login(accounts.osawa);
	const owner = await login(accounts.owner);
	const otherUser = KEEP ? null : await login(accounts.otherUser);

	const documentIds = [];
	for (const document of referenceDocuments) {
		const created = await call(owner, "POST", "/api/reference-documents", {
			json: {
				name: document.name,
				kind: document.kind,
				version: document.version,
				issuingDepartment: document.issuingDepartment,
				lastUpdatedAt: document.lastUpdatedAt,
				url: document.url,
				organizationId: document.organizationId,
				sharedToChildOrganizations: document.sharedToChildOrganizations,
				contentType: "text/plain",
				text: document.text,
			},
		});
		check(
			`E25 registers reference document ${document.name}`,
			created.status === 201,
			`status ${created.status}`,
		);
		documentIds.push(created.json?.id);
	}
	const manageable = await call(
		owner,
		"GET",
		"/api/reference-documents/manageable-organizations",
	);
	check(
		"E-manageable lists the organizations the owner manages",
		manageable.status === 200 && manageable.json.organizations.length >= 1,
		`status ${manageable.status}`,
	);

	const confirmedIds = [];
	const recorderOf = (sample) =>
		sample.assignee === "aoki"
			? aoki
			: sample.assignee === "nishimura"
				? nishimura
				: osawa;
	for (const [index, sample] of samples.entries()) {
		try {
			const assigneeUserId =
				ids[
					`user${sample.assignee[0].toUpperCase()}${sample.assignee.slice(1)}`
				];
			const created = await createConsultation(
				index === 0 ? owner : recorderOf(sample),
				{
					title: sample.title,
					scheduledAt: sample.scheduledAt,
					assigneeUserId,
					organizationId: sample.organizationId,
					participants: sample.participants,
					referenceDocumentIds: index === 0 ? documentIds : [],
				},
			);
			check(
				`E2 registers consultation ${sample.title}`,
				created.status === 201,
				`status ${created.status}`,
			);
			const consultation = created.json;
			const recorder = recorderOf(sample);
			const recordingId = await recordConsultation(
				recorder,
				consultation,
				sample.liveSource ? "live" : "upload",
				sampleChunkBodies(sample),
			);
			const transcribed = await transcribeUntilDone(recorder, consultation.id);
			check(
				`E12 transcribes ${sample.title} to awaitingReview`,
				transcribed.status === "awaitingReview",
				`status ${transcribed.status}`,
			);
			const reviewer = owner;
			const confirmed = await reviewAndConfirm(
				reviewer,
				consultation,
				sample,
				assigneeUserId,
				sample.organizationId === ids.organizationWestConsult
					? nishimura
					: owner,
			);
			const expectedStatus = sample.awaitingReviewOnly
				? "awaitingReview"
				: "confirmed";
			check(
				`E11 leaves ${sample.title} at ${expectedStatus} after review`,
				confirmed.status === 200 && confirmed.json.status === expectedStatus,
				`status ${confirmed.status}`,
			);
			if (!sample.awaitingReviewOnly)
				confirmedIds.push({ id: consultation.id, recordingId });
		} catch (error) {
			check(
				`sample flow ${sample.title} completes`,
				false,
				String(error.message ?? error),
			);
		}
	}

	const detail = await call(
		nishimura,
		"GET",
		`/api/consultations/${confirmedIds[1].id}`,
	);
	check(
		"E3 reviewer sees the consultation in the reviewer's organization",
		detail.status === 200,
		`status ${detail.status}`,
	);

	const captures = await call(
		aoki,
		"GET",
		`/api/consultations/${confirmedIds[0].id}/recordings/${confirmedIds[0].recordingId}/screen-captures`,
	);
	check(
		"E14-list lists the screen captures of a live recording",
		captures.status === 200 && captures.json.items.length === 2,
		`status ${captures.status}`,
	);

	const asked = await call(aoki, "PUT", `/api/questions/${randomUUID()}`, {
		json: { text: "明日の天気はどうですか" },
	});
	check(
		"E27 an unanswerable question is saved as noEvidence",
		asked.status === 201 && asked.json.status === "noEvidence",
		`status ${asked.status}`,
	);
	const questionList = await call(
		aoki,
		"GET",
		"/api/questions?limit=20&offset=0",
	);
	check(
		"E28 lists the asker's own questions",
		questionList.status === 200 && questionList.json.total >= 1,
		`status ${questionList.status}`,
	);

	const trustLevels = new Set();
	let conflictCount = 0;
	for (const expected of sampleData.qa) {
		const questionId = randomUUID();
		const answered = await call(owner, "PUT", `/api/questions/${questionId}`, {
			json: { text: expected.q },
		});
		const detail =
			answered.status === 201
				? await call(owner, "GET", `/api/questions/${questionId}`)
				: { status: 0, json: null };
		for (const citation of detail.json?.citations ?? []) {
			if (citation.trust?.level) trustLevels.add(citation.trust.level);
		}
		conflictCount += detail.json?.conflicts?.length ?? 0;
		check(
			`answers the sample question with its answer and evidence: ${expected.q}`,
			answered.status === 201 &&
				detail.status === 200 &&
				detail.json.status === "answered" &&
				detail.json.answer?.text === expected.a &&
				detail.json.citations?.length > 0,
			`create ${answered.status}; detail ${detail.status}`,
		);
	}

	check(
		"sample answers include all trust levels",
		["high", "medium", "low"].every((level) => trustLevels.has(level)),
		[...trustLevels].join(", "),
	);
	check(
		"sample answers include a conflict",
		conflictCount > 0,
		String(conflictCount),
	);

	if (!KEEP) {
		const expiringCreated = await createConsultation(aoki, {
			title: "保存期間の確認",
			assigneeUserId: ids.userAoki,
			organizationId: samples[0].organizationId,
			participants: samples[0].participants,
			referenceDocumentIds: [],
		});
		if (expiringCreated.status !== 201)
			throw new Error(
				`expiring consultation: status ${expiringCreated.status}`,
			);
		const expiring = expiringCreated.json;
		runWrangler([
			"--command",
			`UPDATE consultations SET retention_until_at = '2020-01-01T00:00:00.000Z' WHERE id = '${expiring.id}'`,
		]);
		const purgeRun = await fetch(`${BASE_URL}/__scheduled?cron=0+17+*+*+*`);
		check(
			"E-purge the scheduled purge runs",
			purgeRun.status === 200,
			`status ${purgeRun.status}`,
		);
		const purged = await call(aoki, "GET", `/api/consultations/${expiring.id}`);
		check(
			"E-purge removes the expired consultation",
			purged.status === 404,
			`status ${purged.status}`,
		);
		const kept = await call(
			aoki,
			"GET",
			`/api/consultations/${confirmedIds[0].id}`,
		);
		check(
			"E-purge keeps consultations not yet expired",
			kept.status === 200,
			`status ${kept.status}`,
		);

		const isolatedConsultation = await createConsultation(otherUser, {
			title: "別のテナントの相談",
			assigneeUserId: ids.userIsolated,
			organizationId: ids.organizationIsolated,
			participants: ["D 家 担当A"],
		});
		check(
			"E2 another tenant registers its own consultation",
			isolatedConsultation.status === 201,
			`status ${isolatedConsultation.status}`,
		);
		const otherUserDetail = await call(
			otherUser,
			"GET",
			`/api/consultations/${confirmedIds[0].id}`,
		);
		check(
			"tenant isolation: another tenant cannot read a consultation by id",
			otherUserDetail.status === 404,
			`status ${otherUserDetail.status}`,
		);
		const otherUserList = await call(
			otherUser,
			"GET",
			"/api/consultations?limit=100&offset=0",
		);
		const otherUserSeesOurs = otherUserList.json.items.some((item) =>
			confirmedIds.some((ours) => ours.id === item.id),
		);
		check(
			"tenant isolation: another tenant's consultation list omits our consultations",
			otherUserList.status === 200 && !otherUserSeesOurs,
			`status ${otherUserList.status}`,
		);
		const ourList = await call(
			aoki,
			"GET",
			"/api/consultations?limit=100&offset=0",
		);
		const ourSeesIsolated = ourList.json.items.some(
			(item) => item.id === isolatedConsultation.json.id,
		);
		check(
			"tenant isolation: our list omits another tenant's consultation",
			ourList.status === 200 && !ourSeesIsolated,
			`status ${ourList.status}`,
		);
		const otherUserDocs = await call(
			otherUser,
			"GET",
			"/api/reference-documents?limit=100&offset=0",
		);
		const otherUserSeesDocs = otherUserDocs.json.items.some((item) =>
			documentIds.includes(item.id),
		);
		check(
			"tenant isolation: another tenant's reference list omits our documents",
			otherUserDocs.status === 200 && !otherUserSeesDocs,
			`status ${otherUserDocs.status}`,
		);
		const otherUserDoc = await call(
			otherUser,
			"GET",
			`/api/reference-documents/${documentIds[0]}`,
		);
		check(
			"tenant isolation: another tenant cannot read our document by id",
			otherUserDoc.status === 404,
			`status ${otherUserDoc.status}`,
		);
	}

	const failed = results.filter((result) => !result.ok);
	console.log(
		`SUMMARY ${results.length - failed.length}/${results.length} passed`,
	);
	if (failed.length > 0) process.exitCode = 1;
};

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});

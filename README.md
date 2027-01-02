# Consultation Knowledge

A business web application for recording face-to-face consultations and answering questions with evidence from reviewed records. The app includes sign-in, tenant and organization settings, users and roles, consultation recording and review, reference documents, evidence-backed questions, and audit history. All example data is fictional.

## Stack

- TypeScript, React, Vite, Hono
- Cloudflare Workers and D1 (SQLite)
- Storybook, Vitest, Playwright, and Biome

## Run locally

Requirements: Node.js 22 or later and npm.

```sh
npm ci
KNOWLEDGE_SEED_PASSWORD='<local sample password>' npm run setup:local
PORT=8787 npm run start:local
```

Open `http://localhost:8787/login`. Invitations do not send email; the invitation screen provides a copyable link. The sample password is only for the local database.

`setup:local` applies the D1 migrations and loads fictional sample users, consultations, and reference documents. `start:local` builds the frontend and runs the Worker locally on port 8787 (or `PORT`). To run the scripted sample walkthrough, keep the app running in fixture AI mode and use a second terminal:

```sh
LOCAL_BASE_URL=http://127.0.0.1:8787 \
SAMPLE_USER=owner@example.com \
SAMPLE_PASSWORD_FILE=/path/to/password-file \
SAMPLE_RECORDING_DIR=/path/to/recordings \
SAMPLE_KEEP=1 npm run sample:local
```

The password file contains the common password for the seeded sample accounts. The URL and owner login are configurable; the walkthrough currently requires the seeded sample organizations, user IDs and other sample accounts. `SAMPLE_RECORDING_DIR` must contain `consultation-1.wav`, `consultation-2.wav` and `consultation-3.wav` (16 kHz, mono, 16-bit PCM). Omit the variable to use silent chunks. The recordings are not stored in the repository. `SAMPLE_KEEP=1` skips the expiry/purge and other-tenant tests; omit it for the complete local walkthrough. The full walkthrough also requires `KNOWLEDGE_PERSIST_TO` to point to the running Worker's local D1 state. Fixture mode is explicitly forbidden when `NODE_ENV=production`; the command is therefore not a general production import procedure.

## Sample consultation audio

The three sample recordings are synthetic. Each was generated from a scripted dialogue with the Kokoro-82M v1.0 text-to-speech model (model weights under Apache-2.0: https://huggingface.co/hexgrad/Kokoro-82M), using `kokoro-onnx` with `kokoro-v1.0.onnx` and `voices-v1.0.bin`. The staff speaker uses `jf_alpha`. Consultation 1 uses `jf_tebukuro` for speaker P1 and `jm_kumo` for speaker P2. Consultation 2 uses `jm_kumo` for speakers P1 and P2, with speaker P2's pitch lowered to 0.92 times. Consultation 3 uses `jf_gongitsune` for speaker P1. The audio is synthesized, not recorded from the voice sources, and is 16 kHz mono 16-bit PCM.

Attribution: the voices `jf_tebukuro`, `jf_gongitsune` and `jm_kumo` were trained in part on the Koniwa `tnc` corpus, which is licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/deed.ja), and whose original voice sources are listed on the corpus page. Sources: [Koniwa](https://github.com/koniwa/koniwa) and [VOICES.md](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md). Any display or distribution of the sample audio must keep this credit.

Consultation 1 was synthesized first; the audio of the product name was then cut out of that recording in two places, and the sample product name on screen is the shortened name (勤怠クラウド) accordingly.

`npm run check:sample-recording -- <path to consultation-1.wav>` checks a recording against the turn timings of consultation 1 in `scripts/sample.json`. It fails when the WAV duration differs from `duration_ms`, when speech does not start within 200 ms of a turn's `timing_ms`, or when a gap before a turn has a peak above 4 on the 16-bit scale (about -78 dBFS). The WAV file is not read from the repository.

The WAV files are not in this repository. Supply them to the walkthrough as described above, or upload them in the recording panel.

## Configuration

There is no default wrangler configuration at the root: every `wrangler` command names its file with `--config`. `wrangler.production.toml` is the production configuration; its database ID is a placeholder and it is never used directly. `wrangler.local.toml` is the local configuration, with the local placeholder database; every local command passes `--config wrangler.local.toml` (`setup:local`, `start:local`, `purge:local`, the walkthrough and the e2e helper).

`npm run deploy:production` is the only production deploy path. It needs the production D1 database ID in `D1_DATABASE_ID`, refuses to start when the ID is missing or is the placeholder, writes a temporary copy of `wrangler.production.toml` with that ID, builds, applies the remote D1 migrations, and deploys the Worker only when the migrations exit 0. On failure it exits non-zero without deploying, and it always removes the temporary copy. The production `AI_DAILY_NEURON_LIMIT` is `"9000"` in the file; the limit is changed in a separate, approved step.

- `AI_DAILY_NEURON_LIMIT`: daily estimated Neuron limit per UTC day between 0 and 9000. Unset or empty means 0, so AI stays off until a value is set. Each AI call reserves its estimate before it runs, and a call whose reservation would take the day's total above the limit is refused, including when calls run at the same time. Invalid or out-of-range values stop AI calls. At the maximum of 9000, the daily fee is at most 0.099 US dollars (9,000 Neurons at the official price of 0.011 US dollars per 1,000 Neurons).

The limit counts only the Neurons this application reserves. It does not count other Workers AI usage in the Cloudflare account, and the estimates can differ from the Neurons Cloudflare bills, so the limit reduces the risk of charges but cannot guarantee zero charges. Usage resets at 00:00 UTC (09:00 Japan time). A limit of 0 keeps AI disabled after the reset as well.

## Commands

- `npm run typecheck`: TypeScript check
- `npm run lint`: Biome check
- `npm test`: Vitest suite
- `npm run storybook`: Storybook on port 6006
- `npm run build-storybook`: static Storybook build

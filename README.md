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

`setup:local` applies the D1 migrations and loads fictional sample users, consultations, and reference documents. `start:local` builds the frontend and runs the Worker locally on port 8787 (or `PORT`). To run the scripted sample walkthrough, keep the app running and use a second terminal. Run `KNOWLEDGE_SEED_PASSWORD='<local sample password>' npm run sample:local`; the walkthrough uses the same password as the seeded users. Set `SAMPLE_RECORDING_DIR` to a directory containing the three sample WAV recordings to use audio; otherwise it creates silent chunks.

## Run the local end-to-end tests

`npm run e2e:local` starts two local Workers (paid sign-up off on port 18811, on on port 18813) with local D1 databases, and a fake external server (port 18812) that stands in for Stripe and the mail service. Outbound calls to any other host are refused. Run `npx playwright install chromium` once before the first run. The screenshots are written to `E2E_SCREENSHOT_DIR` (default `test-results/e2e-screenshots`). To reuse servers that are already running on those ports, set `E2E_REUSE_SERVERS=1`.

## Sample consultation audio

The three sample recordings are synthetic. Each was generated from a scripted dialogue with the Kokoro-82M v1.0 text-to-speech model (model weights under Apache-2.0: https://huggingface.co/hexgrad/Kokoro-82M), using `kokoro-onnx` with `kokoro-v1.0.onnx` and `voices-v1.0.bin`. The staff speaker uses `jf_alpha`. Consultation 1 uses `jf_tebukuro` for speaker P1 and `jm_kumo` for speaker P2. Consultation 2 uses `jm_kumo` for speakers P1 and P2, with speaker P2's pitch lowered to 0.92 times. Consultation 3 uses `jf_gongitsune` for speaker P1. The audio is synthesized, not recorded from the voice sources, and is 16 kHz mono 16-bit PCM.

Attribution: the voices `jf_tebukuro`, `jf_gongitsune` and `jm_kumo` were trained in part on the Koniwa `tnc` corpus, which is licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/deed.ja), and whose original voice sources are listed on the corpus page. Sources: [Koniwa](https://github.com/koniwa/koniwa) and [VOICES.md](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md). Any display or distribution of the sample audio must keep this credit.

The WAV files are not in this repository; register them by uploading them in the recording panel of a consultation detail screen.

## Commands

- `npm run typecheck`: TypeScript check
- `npm run lint`: Biome check
- `npm test`: Vitest suite
- `npm run storybook`: Storybook on port 6006
- `npm run build-storybook`: static Storybook build

## Production deployment

The `Deploy` workflow (`.github/workflows/deploy.yml`) runs only on manual dispatch, in the GitHub environment `production`. `scripts/prepare-production-deploy.mjs` writes `[env.production]` placeholders and `[env.production.vars]` into `wrangler.toml` during the run, and stops when a value is missing. `scripts/check-production-environment.mjs` then checks the secrets registered on the Worker before the build and deploy.

GitHub `production` environment variables, all passed by `deploy.yml`:

- Always: `CLOUDFLARE_WORKER_NAME`, `APP_DOMAIN`, `CLOUDFLARE_D1_DATABASE_NAME`, `CLOUDFLARE_D1_DATABASE_ID`, `CLOUDFLARE_R2_BUCKET_NAME`, `CLOUDFLARE_ACCOUNT_ID`, `APP_BASE_URL`, `SES_REGION`, `MAIL_FROM_ADDRESS`, `PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN`, `PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN`, `PAID_PLAN_MONTHLY_RECORDING_MINUTES`, `PAID_PLAN_MONTHLY_QUESTION_COUNT`, `PAID_PLAN_STRIPE_PRICE_ID`, `PAID_PLAN_STRIPE_TAX_RATE_ID`
- Optional switch: `PAID_SIGN_UP_ENABLED` (`true`, `1`, `invited`, `false`, `0`, or empty for off)
- Required only when `PAID_SIGN_UP_ENABLED` is `true`, `1` or `invited`: `AI_DAILY_NEURON_LIMIT` (positive whole number) and `CLOUDFLARE_VECTORIZE_INDEX_NAME`

GitHub `production` environment secret: `CLOUDFLARE_API_TOKEN`.

Worker secrets, registered with `npx wrangler secret put <NAME> --env production`, required when `PAID_SIGN_UP_ENABLED` is `true`, `1` or `invited`: `SECRET_ENCRYPTION_KEY`, `CODE_HASH_KEY`, `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, `OPERATOR_EMAIL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. With `PAID_SIGN_UP_ENABLED` set to `invited`, also `PAID_SIGN_UP_INVITED_EMAILS`.

The evidence index (binding `EVIDENCE_VECTORS`) is needed when paid sign-up is on. Create it once, with the same dimension as the embedding model (768) and cosine distance, and set its name as `CLOUDFLARE_VECTORIZE_INDEX_NAME`:

```sh
npx wrangler vectorize create <index-name> --dimensions=768 --metric=cosine
```

# TripRescue AI — local passenger prototype

This is an independent publication snapshot with no inherited development history. The faculty deck, private runtime data and restricted policy snapshots are excluded. Historical verification reports describe the original local environment, not tests freshly run in this checkout. See [publication audit](docs/GITHUB_PREP_AUDIT.md) before setup.

Final academic handoff (27 November 2026): [PROJECT_COMPLETION.md](PROJECT_COMPLETION.md) and [demonstration checklist](DEMO_CHECKLIST.md). Includes fresh regression results and a two-call live Sarvam verification.

The landing page is at `/`; the six-section passenger app is at `/dashboard`. Describe and confirm travel requirements, explicitly request flight research, then optionally explore a separate fictional reservation and simulated recovery workflow. No real tickets, payments or airline actions are enabled.

**Start:** `npm run dev`, then open `http://127.0.0.1:3000`. Keep the existing configured n8n schedule running for simulated monitoring; use `npm run worker` only when that schedule is stopped. Do not run two app processes against `.triprescue/db`.

Optional [Sarvam voice MVP](docs/SARVAM_VOICE.md): editable speech drafts and opt-in assistant playback. Disabled until server credentials and unused signup credits are verified; text chat remains available.

Latest evidence: [final functional completion](docs/FUNCTIONAL_COMPLETION.md) — 201 tests, 19 browser tests, matched live n8n audits, and an explicitly failed latest RAG run.

Read the [final prototype handoff](docs/FINAL_PROTOTYPE.md) for exact demonstration steps, current provider limits, screenshots and verification. [Photo credits and licensing](docs/TRAVEL_ASSETS.md). `npm run check` uses isolated unit data; `npm run test:e2e:isolated` builds and tests a disposable source/database copy.

The notes below include historical agency and stage-specific setup. The current handoff takes precedence for passenger navigation and readiness claims.

---

# TripRescue AI

An educational travel-agency recovery workspace. Synthetic passengers, official policy references, version-bound human approvals, durable workflow jobs, and an audit timeline. No ticket, refund, payment, or external message is executed.

## Fresh checkout and publication status

Use Node.js 24 (`nvm use`) and the committed npm lockfile (`npm ci`). Copy `.env.example` only if `.env.local` does not exist; its variable names are documented placeholders, not credentials. Start with `LOCAL_DEMO=1`, the loopback `APP_ORIGIN`, and paid/provider opt-ins disabled. Text intake has a labeled local fallback. Real research, speech and model inference require your own authorized server-side configuration. Never commit `.env.local`.

**RAG is not self-contained in a new clone yet.** The local official policy snapshots and extracted corpus are withheld from Git pending redistribution permission. See [data setup](data/README.md) and [publication audit](docs/GITHUB_PREP_AUDIT.md). Do not claim a fresh clone has grounded recovery evidence until that setup is complete. Existing local data is untouched.

For synthetic monitoring, configure a strong local `WORKER_SECRET` as described in the operations documentation, and run either the worker or n8n schedule, not both for a demonstration. Dependencies and Chromium downloads require internet; the production build also fetches configured web fonts. Install browser binaries with `npx playwright install chromium`. Use `npm run check`, `npm run build`, and `npm run test:e2e:isolated` only after policy data setup. The isolated runner generates its own worker secret and disables providers. The existing GitHub Actions workflow uses the direct browser command and does not set `WORKER_SECRET`; its worker replay test therefore needs a separate CI configuration review. This audit does not change workflow behavior.

[Third-party notices](docs/THIRD_PARTY_NOTICES.md) cover adapted design code and travel imagery. Historical verification reports refer to ignored local artifacts; those screenshots/logs are intentionally not published.

## Run locally

Requires Node.js 24 and npm. No cloud account is required for the synthetic workflow.

```sh
npm ci
test -f .env.local || cp .env.example .env.local
npm run dev
```

Open http://127.0.0.1:3000 and choose a demo role. LOCAL_DEMO=1 is loopback-only, requires no DATABASE_URL, and is automatically disabled on Vercel. The database initializes with synthetic trips. It persists in ignored `.triprescue/db`; use only one app process against that directory. Demo sessions expire after eight hours and are invalidated by a server restart.

This checkout may already contain an ignored `.env.local` with a generated worker secret. Do not overwrite your configuration if you have added credentials.

## Two-minute walkthrough

1. Sign in as Administrator and choose **Try a cancellation scenario**.
2. Read the missing facts and DGCA clause references. Simulated fares are illustrative.
3. Create the approval proposal; inspect its exact text and version; approve it.
4. Enter a response note and simulate the airline response.
5. Enter a resolution note and mark resolved. Open the case report and activity timeline.

## Checks

```sh
npm run check
npm run build
npx playwright install chromium
npm run test:e2e
npm run eval
```

Unit/integration tests use real embedded Postgres (PGlite) with database roles, RLS, and transactions. They do not substitute for testing the hosted Supabase deployment. Browser tests use a local synthetic database; do not point them at a real pilot workspace. Webpack is explicitly used because Turbopack's CSS worker could not bind its internal port in the development sandbox.

## Implemented and conditional capabilities

| Capability                         | Local behavior                                    | External prerequisite                                        |
| ---------------------------------- | ------------------------------------------------- | ------------------------------------------------------------ |
| Trip/case management and approvals | Functional synthetic workflow                     | Supabase for hosted use                                      |
| RLS and durable jobs               | Tested with embedded Postgres                     | Hosted migration + smoke tests                               |
| Policy desk                        | Conservative starter-reference lookup             | Reviewed corpus, Gemini and Pinecone for hybrid retrieval    |
| Flight-status adapter              | Synthetic default; no silent source switch        | Free Aviationstack account; actual India coverage unverified |
| Flight-search adapter              | Development test data only                        | Free Amadeus test credentials                                |
| Voice                              | Text and browser summary playback                 | Free Groq account for transcription                          |
| Agency onboarding                  | Deterministic qualification and draft             | Gemini enables constrained next-step selection               |
| Automation                         | Browser-independent synthetic durable worker       | Running app + `npm run worker`; n8n runtime verification pending |
| Landing page                       | `/welcome`, interest form, anonymous event counts | Hosted database for deployed collection                      |
| MCP                                | Authenticated read-only tools                     | Invited Supabase bearer token for external clients           |

No free provider accounts, policy review, remote deployment, customer interviews, pilots, or cloud credentials are assumed to exist. Cloud integration success and the course's grounded-accuracy/voice-latency gates must be demonstrated separately.

## Project map

- `src/domain/`: deterministic assessment, ranking, and retrieval validation.
- `src/server/`: authentication, database, transactional case engine, budgets, provider and agent adapters.
- `src/app/`: Next.js routes; `src/components/`: operations UI and landing page.
- `supabase/migrations/`: versioned database schema and permissions.
- `automation/`: importable n8n workflow backups; `scripts/`: setup, backup, policy review, evaluation, and worker commands.
- `tests/`, `e2e/`, `evaluation/`: regression tests and evaluation material.
- Root specification files plus `docs/`: architecture, discovery, deployment, operations, and course evidence.

Read `docs/DEPLOYMENT.md` to configure the free hosted pilot and `docs/OPERATIONS.md` before handling real pilot contacts. Passenger data remains synthetic.

## Passenger Stage 2 (17 November 2026)

The correction “destination to Delhi and budget to ₹6,000” now preserves the strict budget and other preferences. Optional server-side OpenRouter interpretation, Duffel test search, offer comparison, immutable approval and durable sandbox-order reconciliation are implemented. Providers remain disabled without configured free/test credentials; no actual model inference or sandbox booking was verified in this workspace. Production bookings and Stage 3 monitoring remain disabled.

See [Stage 2 setup, exact commands, demonstration, architecture and limits](docs/STAGE_2.md). Restart the local app normally to apply additive migration 007; keep the existing database and browser session. Use `npm run test:e2e:isolated` for provider-free verification in a disposable database.

Stage 3 synthetic monitoring runs independently of the browser using `npm run worker`. Keep the application server running and configure the same `WORKER_SECRET` in both processes. See [Stage 3 operations and demonstration](docs/STAGE_3.md). No real booking or airline monitoring is enabled.

Stage 4 adds a separately retryable DGCA evidence-selection investigation after synthetic cancellation. See [Stage 4 results and demonstration](docs/STAGE_4.md) and [local n8n Docker setup](automation/n8n/README.md). Docker/n8n runtime verification remains pending; the CLI worker remains available. Official snapshots remain DRAFT/REVIEW_REQUIRED, and a model response is not a verified entitlement.

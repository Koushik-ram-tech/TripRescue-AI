# Stage 3 — independent synthetic automation

## What changed

A reservation now saves two durable jobs in the same transaction: a simulated delay due at 30 seconds and cancellation due at 60 seconds. The existing scheduled observation is saved immediately. `scripts/worker.ts` calls the authenticated worker endpoint every five seconds, even with no browser open. `src/server/synthetic-worker.ts` claims due work, runs the existing transactional synthetic case processor, persists the evidence-qualified assessment, marks the job done, and records `SYNTHETIC_WORKER_COMPLETED`. The passenger page only refreshes database state; it cannot advance the schedule.

This is autonomous **deterministic processing of a synthetic feed**, not LLM investigation or real airline monitoring. SerpApi results never become synthetic reservations. OpenRouter intake remains unchanged. No payment, booking, airline message, or external model call is introduced by the synthetic worker.

```mermaid
flowchart LR
  P[Passenger starts fictional reservation] --> API[Application server]
  API --> DB[(Existing database: jobs, observations, cases, audits)]
  W[Local worker OR n8n schedule] -->|Bearer-authenticated POST| API
  API -->|claim due job and lease| DB
  API --> S[Transactional synthetic progression]
  S --> E[Deterministic policy assessment and evidence checks]
  E --> DB
  R[Traveler reopens page] -->|read saved state| API
```

## Reliability and security

- Reuses `jobs` due times, unique dedupe keys, three-attempt limit, exponential backoff, 60-second leases and failed-job states. A crashed claim is reclaimable after its lease expires.
- Job completion, observation, case, assessment and worker audit are committed atomically. Session row locks serialize concurrent ticks. A unique trip-to-case constraint and event keys prevent duplicate cases/events.
- Existing active schedules are adopted idempotently by the backend, including those created before Stage 3. Completed demos do not generate new disruptions.
- Worker authentication and existing route/rate protection remain intact. The worker uses server-derived session ownership and checks current membership before effects. Revoked membership leads to bounded failure, not unauthorized processing.
- Worker calls the application over HTTP; it never opens a second copy of the local PGlite database. Keep the application server running.
- The existing legacy evaluation runner now claims only EVALUATE jobs, so it cannot incorrectly consume monitoring jobs.
- Reopening shows saved task statuses, due times and errors. Failures require operator attention/replay after correcting their cause; no silent success is claimed.
- Backup exports now include research history and synthetic sessions. A restore regression resumes pending jobs without restoring browser bearer sessions. Old backups remain accepted.
- No migration or environment-file modification was needed for Stage 3.

## Ranking correction

A supplied budget is a hard ceiling: strict means less than; inclusive means less than or equal. Missing prices and above-ceiling results are excluded. Unknown fares remain possible when no budget is specified. Time preferences rank matching flights first, while alternatives outside the time window display an explicit warning. Prices, schedules and allowances are never invented.

## Demonstration

1. Keep existing `.env.local` credentials and database. Set a random **WORKER_SECRET of at least 32 characters** in your local configuration if it is not already configured. Never put it in frontend variables. The application and worker must receive the same secret and `APP_ORIGIN` (normally `http://127.0.0.1:3000`). Restart the server after configuration changes.
2. Start the app normally with `npm run dev` (or build and start). In another terminal, run `npm run worker`. It prints timestamped results every five seconds. `npm run worker -- --once` performs one tick for diagnostics.
3. Open the passenger page, start a private demo/new conversation and select **Enter Synthetic Booking Demo**. It is a fictional reservation, not a SerpApi purchase.
4. Close the browser tab completely. Leave the application server and worker running. Delay is due after 30 seconds and cancellation after 60 seconds; add polling and processing latency.
5. Observe worker output containing the session/job identifiers and cancellation case identifier. These results follow committed database work; the database audit contains `SYNTHETIC_WORKER_COMPLETED`, `SIMULATED` and `DETERMINISTIC` provenance.
6. Reopen the page. Expect cancellation, DONE jobs, a recovery review, missing evidence and citation review labels. This is not a resolved refund/rebooking.
7. For pending recovery: start another scenario, stop the worker after delay with Ctrl-C, wait beyond cancellation, then restart `npm run worker`. The pending cancellation runs once. Restart again: no second case or cancellation audit should appear. A crash during a claimed transaction may require up to 60 seconds for lease expiry before recovery.
8. End the demo to stop further progression. Browser logout does not itself cancel a saved monitoring task; use End Demo. No worker can run while the computer is asleep or the application is stopped.

## n8n evidence and setup

`automation/synthetic-monitoring.workflow.json` contains an inactive Schedule Trigger (10 seconds) connected to an authenticated HTTP Request for `/api/v1/worker/run`, with bounded HTTP retries. Credentials are placeholders, never embedded secrets. Existing recovery/report/error workflow exports remain available.

The official [Schedule Trigger documentation](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.scheduletrigger/) requires publishing the configured workflow and describes interval/timezone behavior. [HTTP Request documentation](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/) documents generic header authentication.

To run locally: import the file into self-hosted n8n, set `TRIPRESCUE_APP_ORIGIN`, select a Header Auth credential named `Authorization` with value `Bearer <WORKER_SECRET>`, and publish the workflow. Use Asia/Kolkata timezone. Prefer host-local n8n for the loopback-only demo; do not relax origin/host checks to accommodate a remote container. Use n8n **or** the CLI worker for the standard demonstration; simultaneous schedules can exhaust the shared 20-request/minute worker rate limit even though duplicate processing is protected.

**Execution limitation:** n8n is not installed in the verification environment. The export and endpoint are provided, but a genuine imported/published n8n execution-history screenshot remains outstanding. A CLI worker execution is not represented as n8n execution. No account or paid service was activated.

## Remaining faculty agent gaps

| Agent | Existing implementation | Outstanding evidence/capabilities |
| --- | --- | --- |
| RAG | `policySearch` in `src/server/agents.ts`: keyword retrieval, optional Gemini/Pinecone hybrid retrieval and validated citation selection. Synthetic recovery uses deterministic rules and evidence qualification. | Human review/activation of current DGCA corpus; amendment/applicability review; credentialed hybrid end-to-end evaluation; fixed human-reviewed 50+ question dataset with >90% grounded applicability; deployed agent evidence. Worker does not perform autonomous RAG tool research. |
| Voice | `transcribe` in `src/server/agents.ts`: gated Groq file transcription; existing browser speech summary/consent UI. | Streaming conversation, interruption handling, passenger assistant tool integration, deployed voice demonstration and measured <2-second target. No voice approval. No new credentialed voice measurement. |
| Sales | `qualifyLead` in `src/server/agents.ts`: deterministic qualification, optional model next-step selector, stored outreach draft and audit. | Full CRM integration, multi-source company research/enrichment, durable follow-up task workflow and deployed evaluation evidence. No outreach is sent. |

Three deployed agents are still not demonstrated by this Stage 3 worker. Real interviews, pilots and faculty acceptance of passenger-first scope remain human work. These gaps are not replaced with generated evidence.

## Operating limits

Local application + running worker/n8n are required; this is browser-independent, not always-on hosted infrastructure. There is no availability SLA, production flight feed, automatic airline action, or new LLM reasoning. Missing reviewed DGCA evidence remains REVIEW_REQUIRED. Job processing is bounded per tick (10 synthetic jobs); backlog may increase latency. An operator must correct/replay failed jobs through existing authorized administration. PostgreSQL multi-process deployment behavior is not established solely by local PGlite tests.

## Final verification results

- Baseline: **167 tests across 15 files**, TypeScript and ESLint passed before implementation.
- Final: **173 tests across 15 files**, TypeScript and ESLint passed (`FREE_PROVIDERS_CONFIRMED=0 npm run check`). Six new tests cover backend draining/replay, expired leases/revocation, concurrent ticks/ended demos, backup resumption, budget boundaries and timing explanations. Two old ranking assertions were corrected to enforce the requested hard-budget behavior.
- Full isolated production build and **13/13 Playwright tests passed**. The former browser-dependent scenario was replaced with the closed-tab backend/restart scenario; all other browser coverage was retained. Worker requests without credentials or with invalid credentials return 401.
- Closed-tab test: actual CLI worker subprocess runs while the only page is closed; delay is observed through read-only persisted state. The worker stops, cancellation becomes due, and a new worker process creates the case before reopening. A repeated tick leaves one cancellation audit and exactly two completed worker-task audits. Reopening and reload display the saved evidence-qualified recovery review.
- Final isolated workspace: `/var/folders/nr/4wnmz14s35q9hpmt8qw960d40000gn/T/triprescue-stage1-Ra7x3E`. Existing `.triprescue` was not opened by test processes.
- n8n export JSON, schedule interval and authenticated HTTP configuration validated; actual n8n execution **not run**.
- Logs: `artifacts/stage3/baseline.log`, `artifacts/stage3/check.log`, `artifacts/stage3/browser-build.log`. Browser source evidence: `e2e/passenger.spec.ts`, test “backend worker progresses with closed tab and recovers pending jobs after restart”. The test also attaches worker stdout/stderr to Playwright test information.
- `git diff --check` passed. No provider activation, real payment, airline messaging, database reset, destructive migration, or Stage 4 work occurred.

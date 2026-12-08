# Final functional completion — 24 November 2026

**Verdict: COMPLETE LOCAL PROTOTYPE, with a provider-dependent RAG limitation.** The passenger journey, actual flight research, separate synthetic reservation, independent n8n monitoring, single recovery-case creation and explicit investigation failure handling were demonstrated. This is not a production travel service or a claim that the latest recovery investigation succeeded. Successful live RAG inference remains blocked by provider timeout/rate limiting in this run.

## Actual live demonstration

All times below are IST on 24 November 2026. One new fictional journey was created; previous passenger records were preserved. The actual passenger UI extracted BLR–BOM for 8 December 2026 through OpenRouter model `nvidia/nemotron-3.5-lightning:free`. One explicit SerpApi search returned **53 results** (HTTP 200). Results and confirmed requirements survived refresh. There were no automatic additional research calls. These are real provider research results, not reservations or tickets.

The separate synthetic reservation was created at **10:33:55.724**. Its browser tab closed at **10:33:55.738**, before either disruption. No separate CLI worker was started for this demonstration. The published n8n workflow processed both jobs; reopening Recovery displayed the cancellation.

| n8n execution | Event / final attempt result | Saved audit time | Worker run ID |
|---|---|---|---|
| 5373 | Delay completed | 10:34:33.860 | `c45a214f-db8e-4c47-a971-8273d17e8e93` |
| 5376 | Cancellation completed; RAG attempt 1 later timed out | 10:35:03.881 | `c96f477a-f10b-4619-98f8-d170d5813c54` |
| 5381 | RAG attempt 2: HTTP 429 | 10:35:54.113 | `48ff2f7c-6258-48bc-806f-6eb92bf3d7dd` |
| 5388 | RAG attempt 3: HTTP 429, FAILED | 10:37:04.485 | `1fc227bc-8cc9-4a22-a29f-1a25d7185631` |

Workflow: `rIOnQw2hPSl7Lqfh`; published version: `cf1fd1e9-e702-4087-be25-bdc3b5344d6e`. Execution outputs match saved `WORKER_JOB_CLAIMED`, `SYNTHETIC_WORKER_COMPLETED` and `RECOVERY_RAG_ATTEMPT_FAILED` audits by run ID and job ID. The audit caller field is `UNSPECIFIED`; attribution comes from these matched IDs, not an assumed caller label or HTTP success.

- Synthetic session: `861cfc88-e16f-4033-9147-f237de802f66`.
- Trip: `3a7f408d-737c-426a-be36-93bf0fbd9fd7`.
- Delay job: `53e1432b-622c-4b16-9da8-d70811b208bb`, DONE, one attempt.
- Cancellation job: `6a38aef0-f256-406d-872c-5a08d4d82e0b`, DONE, one attempt.
- **Exactly one recovery case**: `cea8fa1e-10a3-4ba1-9a2e-04e1fedd15f3`, UNDER_REVIEW.
- Investigation job: `78ab93eb-361b-41fc-838c-b082044a717e`, **FAILED**, 3/3 attempts, final code **OPENROUTER_RATE_LIMITED**. Leases cleared.

Attempt 1 received HTTP 200 headers but timed out while reading the completion body (`OPENROUTER_TIMEOUT`, `COMPLETION_BODY`). Attempts 2 and 3 received HTTP 429 (`COMPLETION_HTTP`). **Zero investigation records were persisted. No validated recovery model result or citation grounding is claimed.** Intake inference succeeded; that does not prove recovery inference succeeded. This run does not establish model incompatibility or a citation-validation failure.

The database was checked through a consistent copy taken while the task-started application was briefly stopped, then restarted. The original database was not reset. Audit queries were restricted to the new fictional journey. The browser artifact captured an earlier PENDING state; the later database audit at **10:40:57** establishes the final FAILED state.

Evidence (local, sanitized):

- [Live UI summary](../artifacts/functional-completion/live-passenger.json)
- [Database audit, including case count and terminal job states](../artifacts/functional-completion/database-audit.json)
- [Matched n8n execution and worker audits](../artifacts/functional-completion/matched-worker-evidence.json)
- [Published workflow and execution evidence](../artifacts/functional-completion/n8n-evidence.json)
- [Actual research screenshot](../artifacts/functional-completion/live-research.png), [reopened recovery screenshot](../artifacts/functional-completion/live-recovery.png) (interim investigation state)

## Bugs fixed in this verification

| Files | Correction and regression evidence |
|---|---|
| `src/server/recovery-rag-worker.ts` | Retry classification now controls rescheduling: permanent validation failures stop immediately, transient failures retain bounded retries. Quota errors retain their exact code and next-day cooldown. Explicit retries cannot bypass `available_at`; the same job/case is reused with ownership/version guards. |
| `src/server/recovery-failure.ts` | Preserve long Retry-After values instead of truncating to one hour; support HTTP-date and 503 cooldowns. |
| `src/server/openrouter.ts` | Catalog transport/HTTP failures retain safe stage, status and retry diagnostics rather than becoming generic failures. |
| `src/components/passenger.tsx` | Scope child state to conversation/demo identity so selections and consent do not carry between journeys. |
| `src/components/dashboard/FlightsPage.tsx` | Surface saved-research/configuration failures, expose restoration progress and avoid a new search while restoring. Fixed an early return that hid the new error message when the provider was unavailable. |
| `src/components/dashboard/RecoveryPage.tsx` | Correct retry explanation; no visual redesign. |
| `tests/recovery-rag.test.ts`, `tests/openrouter.test.ts` | Cover permanent failure and explicit reprocess, three-attempt exhaustion, long/date/503 cooldowns, catalog 429, quota exhaustion without a provider call, and accurate intake fallback diagnostics. |
| `e2e/passenger.spec.ts` | Saved-research failures are visible without automatic provider searches. Existing isolation, origin and consent assertions retained. |

Verification-only scripts: `scripts/verify-passenger-live.mjs`, `scripts/read-n8n-evidence.cjs`, `scripts/verify-functional-audit.mjs`. The database audit script refuses the original database path; the n8n reader uses read-only SQLite and allow-listed output. No secrets or confidential model responses are included in reports. Documentation changes: this report, README and VALIDATION.

## Final automated verification

- TypeScript: passed.
- ESLint: passed after converting the new CommonJS evidence reader's import to dynamic import.
- Unit/integration: **201/201**, **16 files**.
- Optimized production build: passed in a disposable copy.
- Isolated Playwright: **19/19**.
- Logs: [check.log](../artifacts/functional-completion/check.log), [build-and-browser.log](../artifacts/functional-completion/build-and-browser.log).

The isolated suite uses fixtures/disabled providers, not live search or LLM evidence. It covers passenger isolation, origin validation, confirmation, recovery retry consent, evidence rejection, worker restart/pending-job recovery and duplicate prevention. Live n8n proves closed-tab monitoring; pending-worker restart recovery was exercised in isolated tests, not by interrupting a live pending job. Actual local server restart preserved the completed journey and session records.

## Remaining limitations and operating boundaries

- Latest live RAG result is FAILED, not an invented explanation. Retry only explicitly after cooldown; free-provider availability cannot be guaranteed. No paid fallback or model/provider activation was added.
- Reviewed DGCA applicability is not established by merely retrieving official text. `REVIEW_REQUIRED` / `UNVERIFIED_REFERENCE` protections remain; missing facts and unreviewed evidence do not create passenger entitlements. Deterministic recovery information is distinct from validated LLM analysis.
- Monitoring is autonomous from the browser, but requires the Mac awake, the application running, Docker running and the published n8n schedule enabled. It is a synthetic feed, not real airline disruption monitoring.
- n8n initially reported connection refused while the app was offline; starting the app restored access. The existing published workflow, credentials and schedule were not edited. Its 10-second trigger, authenticated loopback endpoint and 90-second request timeout were inspected from the published version. The repository JSON is an inactive import template, not proof of the live deployment.
- There are no real tickets, payments, cancellations, refunds or airline communications. Research prices and external links do not constitute a reservation. Duffel remains inactive.
- Voice, sales-agent deployment, interviews/pilot evidence and broader faculty outcomes are not certified by this functional run. No new agents/features were added. Hosted production readiness, reviewed policy activation and reliable live recovery inference remain separate work.

## Exact local startup and demonstration

Use the existing installation and `.env.local`; do not replace credentials, seed/reset the database or start two applications against `.triprescue/db`.

```sh
cd /path/to/TripRescue
npm run dev
```

If port 3000 is already serving this app, use it instead of starting a second process. Open `http://127.0.0.1:3000/dashboard`. Local configuration uses `LOCAL_DEMO`, `APP_ORIGIN`, `WORKER_SECRET`, `FREE_PROVIDERS_CONFIRMED`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` and `SERPAPI_API_KEY`. Preserve their existing values; local demo does not require configuring a hosted `DATABASE_URL`.

If Docker/n8n is stopped:

```sh
open -a Docker
# After Docker Desktop is ready:
docker compose -f automation/n8n/compose.yaml up -d
```

Docker Desktop host networking must remain enabled. Open `http://localhost:5678`, use the existing published workflow and existing header credential; do not import a duplicate schedule. Keep the loopback origin and authenticated worker endpoint unchanged. Do not also launch `npm run worker` while n8n is scheduling; that command is the alternative when the n8n schedule is intentionally stopped.

1. Open Assistant in a private fictional traveler session. Ask for BLR–BOM on **8 December 2026**, one adult, with your chosen budget/time preference. Use a future date if repeating later.
2. Review and confirm interpreted requirements. Explicitly request flight research once. Inspect prices, schedules and warnings; sort/filter/restore without requesting another provider search.
3. Start the separately labeled synthetic reservation using the confirmed journey. It is fictional; do not enter real identity or payment information.
4. Close the passenger tab entirely. Keep the Mac awake and app/n8n running. Delay is scheduled about 30 seconds later and cancellation about 60 seconds later, subject to the 10-second scheduler and job processing.
5. Reopen the same browser/session and visit Trips/Recovery. Check the simulated cancellation, one case, next steps and expandable evidence/investigation status. A provider failure should remain visibly failed; no inference is implied by a recovery card.
6. In n8n Executions, match the worker response run/job IDs to saved worker audits. HTTP 200 alone is insufficient. For this completed run, use the evidence links above rather than consuming more provider quota.
7. If retrying a failed investigation, explicitly consent after its cooldown. It reuses the case/job; do not recreate the reservation to retry. This consumes provider allowance and may again be rate limited.

To repeat automated checks safely: `npm run check`, then `npm run test:e2e:isolated` (includes production build and disposable browser/database testing).

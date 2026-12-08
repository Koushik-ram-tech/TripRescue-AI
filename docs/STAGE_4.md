# Stage 4 — n8n setup and DGCA evidence-based recovery

**20 November update:** actual n8n monitoring execution is now verified. The new RAG run failed safely with recorded provider/validation errors; see “Runtime investigation — 20 November 2026” below. Earlier checkpoint results are retained as historical evidence.

## Checkpoint status

**A: prepared, runtime blocked.** Docker Desktop, Docker CLI and n8n are absent. Compose, persistent storage, loopback networking and encrypted-credential instructions are supplied in `automation/n8n/README.md`. No n8n execution is claimed. Actual import, credential assignment, publication, connectivity, closed-browser execution and redacted execution-history capture remain necessary.

**B: implemented with genuine free OpenRouter inference demonstrated in an isolated synthetic workflow.** It is deliberately an extractive RAG agent: the model selects source passages and structured next steps, while the server renders source text and fixed safety wording. It is not an unrestricted legal-advice chatbot or a human-reviewed entitlement engine.

## Beginner-friendly architecture

A cancellation creates two independent pieces of work. The existing processor saves the recovery case and deterministic assessment. It also creates a `RECOVERY_RAG` job. That job retrieves official-policy text, asks OpenRouter to select relevant clauses and exceptions, validates the returned identifiers, then stores its analysis and model provenance. The traveler does not click an investigation button. The same authenticated worker endpoint can be called by the CLI worker or the prepared n8n schedule.

```mermaid
flowchart LR
  S[n8n schedule or CLI worker] --> W[Authenticated worker endpoint]
  W --> M[Durable synthetic monitoring job]
  M --> C[(Case + deterministic assessment)]
  M --> J[(Separate RECOVERY_RAG job)]
  W --> J
  J --> R[Local Postgres full-text retrieval]
  P[Hashed official snapshots: DRAFT] --> R
  R --> O[Free-only OpenRouter structured tool]
  O --> V[Schema and citation allowlist validation]
  V --> I[(Investigation + model provenance + audit)]
  I --> U[Passenger Recovery Plan]
```

Files: `src/server/recovery-rag.ts`, `recovery-rag-worker.ts`, `synthetic-worker.ts`, existing `openrouter.ts` eligibility gate, migration `009_recovery_rag.sql`, and the existing flight-planning component. No new dashboard or provider was added.

## Regulatory snapshots and provenance

Original bytes and extracted corpus are in `data/policies/`. The rebuild script is `python3 scripts/build-policy-corpus.py` (Poppler and Tesseract required). Each chunk preserves source hash, version ID, clause, page, extraction method and exact extracted text. Chunk windows target 320 words with 50-word overlap where splitting is necessary. Original PDFs remain available for checking OCR and context.

| Official source | Document metadata inspected | Ingested version / status |
| --- | --- | --- |
| [DGCA CAR Section 3 Series M Part IV](https://www.dgca.gov.in/digigov-portal/Upload?attachId=we1PSlOuQhYdHcwKKrm7ew%3D%3D&flag=iframeAttachView) | Rev. 4, 25 Jan 2023; effective 15 Feb 2023; 8 pages | `m4-3b4b50844edc6a46`, 78 chunks, PDF text, DRAFT |
| [DGCA CAR Section 3 Series M Part II](https://www.dgca.gov.in/digigov-portal/Upload?attachId=gt0eDcR4GBzhttbf9z2l4g%3D%3D&baseLocale=en_US&flag=iframeAttachView) | Rev. 3, 24 Feb 2026; effective 26 Mar 2026; 3 scanned pages | `m2-558ecee1d535b630`, 17 chunks, OCR, DRAFT |
| [MoCA AirSewa guidance](https://www.civilaviation.gov.in/airsewa) | Official web snapshot retrieved 18 Nov 2026; includes platform-transition information | `airsewa-24844f77cc927639`, 2 chunks, HTML text, DRAFT |

The refund revision/effective dates were checked on the scanned cover and revision footer. OCR labels e/j/l were corrected against page images by the coding agent; no human review is implied. AirSewa's stored snapshot date is explicitly `SNAPSHOT_ONLY`, not a legal effective date. Its operational availability is not guaranteed.

These are the documents returned by the official URLs on the verification date. An exhaustive amendments/register review and human legal/applicability review have **not** been completed. All source metadata says `humanReviewed=false` and `latestAmendmentVerified=false`. No earlier version is silently claimed to be current, and no DRAFT was activated. Every displayed excerpt remains UNVERIFIED_REFERENCE and the overall result REVIEW_REQUIRED.

## Retrieval, inference and validation

- Uses the existing `policy_versions`, `policy_sections` and generated Postgres full-text index; no embedding service is needed. Draft access is an explicit server-only recovery path. Existing authenticated policy/RLS visibility is unchanged.
- Repeated ingestion verifies original file hashes and does not rewrite existing versions. Superseded and future-effective versions are excluded. The versioned official snapshot set is distinct from arbitrary uploaded material.
- Retrieves cancellation/refund passages and extraordinary-circumstance context. This first slice targets synthetic domestic cancellation, not comprehensive investigation of every policy topic.
- Sends only allowlisted synthetic disruption facts and public excerpts. No names, PNRs, ticket numbers, passenger conversation or real search data are sent.
- Reuses the free-only model eligibility check; verifies zero pricing and required structured-tool capabilities, disables paid fallbacks, caps combined reasoning/output at 4,000 tokens with a 45-second completion deadline and reserves a maximum of ten recovery inferences/day in the shared database. One model call per attempt; three job attempts maximum.
- The tool schema accepts applicable clause IDs, exception IDs, missing-fact enums, next-action enums and abstention. It rejects extra fields such as monetary guarantees, invented prose or action tools. Unknown citations and empty unsupported conclusions fail validation. Rendered substantive passages come from retrieved source text, not model-written legal claims.
- Citation identity validation does **not** establish semantic applicability. Human review is still needed; unreviewed excerpts can contain OCR errors or missing context. Recommended actions are suggestions, never executed airline actions.
- Store result, source snapshots/excerpts, model, provider request ID, token usage, timing and prompt version in `recovery_investigations`. Audit events link the job/case. A failed/invalid attempt leaves the deterministic assessment intact and retries separately. Disabled inference records SKIPPED, never model-generated fallback prose.
- Worker claims/commits are lease-fenced. Membership is checked before sending facts and again before saving results. Inference occurs outside the database transaction. A crash may repeat a provider request after lease expiry, but cannot duplicate the stored outcome for the same job; the quota still applies.

## Actual OpenRouter evidence

`artifacts/stage4/real-inference.json` records an actual cancellation → RAG job → persisted investigation in a disposable PGlite database. It returned `LLM_COMPLETED`, model **particle-ai/particle-1:free**, provider request **gen-1794973759-J6OCYJKAPyFEIe8hJS7n**, **5,009 tokens**, **6,130 ms** inference-path latency, with four selected valid citations. This is genuine inference, not a fixture. The initial smoke attempt failed without a validated result; a subsequent isolated attempt succeeded. No exact cause is asserted for the first generic failure.

This smoke run exercised the backend workflow, not n8n. Automated model-response fixtures are labeled as fixtures. Browser regression uses disabled providers and verifies SKIPPED; it is not presented as a live browser inference recording.

## Browser-and-worker demonstration

1. Restart the existing app normally. The additive migration runs through the existing local migration runner; it adds provenance fields and the protected investigation table. Do not delete `.triprescue` or run a reset. Existing environment files were not changed by implementation.
2. Keep the configured free OpenRouter key/model and `FREE_PROVIDERS_CONFIRMED=1` only if already approved; the verified setup used the existing configuration. With the gate off/missing credentials, expect SKIPPED instead of model inference.
3. Run `npm run worker` while Docker/n8n is unavailable. Once n8n is installed and ready, stop this CLI process **before** publishing the n8n workflow. Follow `automation/n8n/README.md` for the exact import and encrypted credential setup.
4. In a new passenger conversation, click Enter Synthetic Booking Demo. Close the tab. Leave the app and one worker/scheduler running. Delay is due around 30 seconds, cancellation around 60 seconds; investigation runs afterward, with extra inference/retry latency.
5. Inspect worker results: synthetic job/case IDs followed by investigation status. Reopen the passenger page. Read the Grounded policy investigation section, model provenance, selected excerpts, missing facts and REVIEW_REQUIRED label. No action or guaranteed compensation has occurred.
6. Restart the worker or repeat its endpoint: completed jobs must not create another case/investigation. Pending work resumes; expired RAG leases take up to 90 seconds to reclaim. Failed jobs require authorized operator replay after fixing the cause. A new demo can also demonstrate a newly configured provider; a completed SKIPPED job is not silently rerun.
7. Ending a demo stops synthetic monitoring, but a recovery investigation already queued remains case work and may finish. Logout does not erase saved tasks. Worker operation still requires an awake machine and running app.

For a disposable credentialed backend demonstration: `node --import tsx scripts/verify-recovery-rag.ts`. It uses memory-only database storage and writes redacted evidence, without opening the existing database. It consumes a free provider request when eligible. Ordinary tests never enable providers.

## Evaluation and unmet gates

`evaluation/recovery-scenarios.json` contains **50** distinct reviewable questions covering cancellations, delays, refunds, exceptions, missing evidence, dates, foreign carriers, prompt injection and grievances. Reference answers are deliberately null in `recovery-reference-review.json`; `REVIEW_PROCESS.md` specifies separate source review and independent answer review.

Actual local run: **50/50 nonempty retrieval results**. Genuine model smoke: **1 scenario**, **4/4 selected citation identifiers valid (100%)**. These are mechanical scores, not grounded factual accuracy. **Human-reviewed answers: 0. Grounded factual accuracy: unmeasured. Refusal/abstention quality: unmeasured. >90% faculty threshold: not established.** We did not run 50 model calls or pretend generated reference answers were human-reviewed truth.

Run `node --import tsx scripts/evaluate-recovery.ts` to reproduce retrieval and smoke-evidence scoring. This writes `artifacts/stage4/evaluation.json` and uses a disposable database.

## Remaining scope

- Actual n8n installation/import/publication/execution evidence is outstanding.
- RAG needs human source/OCR/amendment review, validated applicability, independent references, a full credentialed evaluation and deployment evidence. It is bounded extractive selection, not unrestricted legal reasoning.
- Voice: streaming interaction, interruptions, passenger tool integration, deployed evidence and measured latency remain outstanding.
- Sales: CRM integration, multi-source research, durable sales follow-ups and deployed evaluation remain outstanding.
- Local Postgres/PGlite tests do not certify hosted Supabase or production multi-worker deployment. No uptime guarantee; no real status feed, bookings, payments, refunds or messages.
- Stage 5 is not authorized or started.

## Final verification — 18 November 2026

- Baseline: **173 tests** passed before Stage 4 changes.
- Final `FREE_PROVIDERS_CONFIRMED=0 npm run check`: **180 tests across 16 files**, TypeScript and ESLint passed.
- Complete isolated optimized production build and **13/13 Playwright tests passed**. Browser coverage includes closed-tab worker execution/restart, stored recovery, explicit SKIPPED investigation with disabled providers, session isolation, unauthorized worker requests and origin protection.
- Final isolated workspace: `/var/folders/nr/4wnmz14s35q9hpmt8qw960d40000gn/T/triprescue-stage1-msrvNw`. Original `.triprescue` data and `.env.local` were not modified/opened by test processes.
- New regressions cover immutable ingestion/provenance, superseded exclusion, fabricated citations/guarantees, structured model fixtures, idempotency, RLS, unexpected-field stripping, disabled inference, retries, lease recovery, backup restoration and revoked membership.
- A new restore test exposed the old backup identifier validator rejecting the legitimate `sha256` column. The validator now accepts digits after the first identifier character while continuing to reject SQL punctuation; identifiers remain quoted.
- Compose YAML syntax, inactive workflow JSON and loopback settings validated using local parsers. Docker Compose runtime validation and n8n execution are still unavailable, not passed.
- Genuine model and retrieval scores are recorded above; no external providers were enabled in ordinary tests.
- `git diff --check` passed. Evidence logs: `artifacts/stage4/baseline.log`, `check.log`, `browser-build.log`, `real-inference.json`, `evaluation.json`.
- Automatic approval review timed out on one final browser-command authorization. The permitted retry succeeded; no test remains blocked by that timeout.

No real booking, refund, payment, airline message, paid fallback, new account, hosted deployment or Stage 5 work was performed.

## Runtime investigation — 20 November 2026

This section supersedes the earlier n8n-unavailable status. The existing published workflow is now running in n8n 2.48.4. It was inspected read-only; its credentials, schedule and configuration were not changed.

### Historical SY940 evidence

The saved trip was created at 10:27:50.785 IST. Monitoring jobs `96a7bc17-a5da-470a-a934-729608c5f0f9` and `edf24631-3199-44e7-a7c5-0adeb21db190` completed at 10:28:20.790 and 10:28:50.971 IST. Both took one attempt. The recorded `created_by`/audit actor identifies the traveler on whose behalf work happened, **not the scheduling process**. Completed leases were cleared and no historical claim/caller record existed.

n8n executions 22 and 25, at 10:28:23.848 and 10:28:53.858 IST, returned empty synthetic results. Inspection of executions around both completions found no n8n request overlapping those completion timestamps. A separate CLI worker, PID 6779 under `npm run worker` PID 6753, was still running and had started at 10:23:09 IST. It is the strongly supported competing trigger, but the old records cannot conclusively attach its PID to the historical claims. Terminal scrollback could not be retrieved. Do not present inference as a captured process log.

The application server performed the transactional work; n8n's empty results are expected when another caller has already consumed due jobs. HTTP success in n8n means the endpoint answered, not that a job or LLM inference succeeded.

Historical RAG job `7e4d2abe-9004-4660-81f3-c2a1af2fec5d` failed after three attempts with `OPENROUTER_UNAVAILABLE`; no investigation was saved. That exact old code is emitted after a non-success completion HTTP response. It proves the pipeline reached completion HTTP and excludes missing-reviewed-evidence or output-validation failure as the stored failure category. It does not reveal the original HTTP status. Only three application recovery requests were counted that day, below the app's ten-request cap.

An isolated reproduction using the configured integration returned catalog HTTP 200 and completion HTTP **429**, with provider message “Provider returned error.” This proves rate limiting in the reproduction, not the precise rate bucket or historical status. No API keys, provider response text, or credentials are retained in new operational diagnostics.

### Minimal corrective changes

- `src/server/worker-trace.ts`, worker endpoint, synthetic worker and RAG worker: server-generated run ID returned in HTTP responses and included in claim/completion/failure audit records; claim records retain attempt, timestamp and lease deadline. The CLI sends a fixed caller label. Caller labels are diagnostic hints, not authorization; n8n attribution comes from matching its actual response run ID to database records.
- `src/server/recovery-failure.ts` and `recovery-rag.ts`: distinguish HTTP 429, access denial, other HTTP failure, malformed response, invalid output and invalid citations. Malformed-response diagnostics contain only safe finish-reason/category, tool count and schema paths, never generated text or secrets.
- `recovery-rag-worker.ts`: records safe attempt diagnostics and job outcome; honors Retry-After for HTTP 429 with a 60-second minimum and one-hour cap, retaining three-attempt bounds and lease checks. External limits are not bypassed and paid/provider fallbacks are not enabled.
- `synthetic.ts` and existing passenger component: expose the saved error code, attempt count and pending retry eligibility time. Historical generic failures explicitly remain nonspecific.
- `scripts/worker.ts`: caller label only; CLI functionality is preserved. Only the confirmed duplicate PID 6779 was gracefully stopped for n8n-exclusive verification. Next.js and n8n remained running.
- Regression tests cover HTTP-429 delay, audit correlation, secret omission, access-error classification, retry bounds and malformed structured responses. No schema migration was needed.

### New actual n8n verification

A fresh synthetic passenger identity and reservation were created through the actual local passenger UI, then the tab was closed. The verification script only read saved passenger state afterward; it never called the worker endpoint.

- n8n execution **161**, 11:35:13.851 IST: processed delay job `77403f93-5eff-43cc-9fad-66d5486a78d5`, run ID `2f03d0a8-0327-4548-ac9f-191c0bc0068a`.
- n8n execution **164**, 11:35:43.854 IST: processed cancellation job `e84f5270-1891-4309-87d8-920c2215fed5`, run ID `6f891bf8-6258-4ef5-9b75-5b0db6b7eb64`, created case `c0d7b3f5-76a5-4ad2-a11e-57083608a0c2`.
- RAG attempts in executions **164** and **167** received HTTP 200 but failed required response-schema validation. Those attempts preceded the additional response-shape instrumentation, so their exact malformed field/model/finish reason cannot be reconstructed.
- Execution **169**, 11:36:33.850 IST: completion HTTP **429**, `OPENROUTER_RATE_LIMITED`, attempt 3, job FAILED. No further automatic retry is scheduled after exhaustion.
- A fresh forensic copy confirmed one recovery case, both monitoring jobs DONE once, one RAG job with three attempts, and matching run IDs in claim/failure/completion audits. Later empty ticks did not create duplicates. Reopening the UI displayed the explicit failure and preserved deterministic review.

**No successful or grounded LLM result is claimed for this verification.** Draft DGCA evidence remains review-required; it did not cause the observed provider/response failures.

Evidence under `artifacts/automation-diagnosis/`: `historical-state.json`, `n8n-historical-summary.json`, `provider-reproduction.json`, `n8n-new-summary.json`, `new-job-audit.json`, `new-scenario.json`, and `new-scenario.png`. Database inspection opened disposable filesystem copies, never a second PGlite process on the original directory. Original failed jobs/audits were not reset or replayed.

### Manual verification

1. Keep Next.js and the existing published n8n workflow running. Leave the duplicate CLI worker stopped; run only one scheduler for normal demonstrations.
2. In a new passenger conversation start a synthetic booking, close the tab and inspect n8n executions after roughly 30/60 seconds. Look for nonempty `synthetic` and copy its `jobId` and response `runId` for audit correlation.
3. Inspect the `investigation` object separately from n8n's green HTTP status. `processed:false` without a job ID means no job was claimed; `jobId` plus `error` is a real failed attempt. HTTP 429 now reports its code and next retry time when attempts remain.
4. Reopen the conversation. Expect either validated model provenance or an explicit failure/attempt state. An external free-provider limit cannot be repaired by weakening validation. Wait for provider availability; an authorized operator may replay a failed job afterward. Historical jobs are not automatically rewritten or retried by this fix.
5. Repeat an n8n tick: completed jobs should not reappear and the case count remains one. Real bookings, refunds, payments and airline communications remain disabled.

Final fix checks: **183 tests / 16 files**, TypeScript, ESLint, optimized production build and **13/13 Playwright tests passed**. Runtime evidence mechanically matched both n8n monitoring run IDs to their completion audits. `git diff --check` passed. The browser-command approval review timed out once; a permitted retry succeeded. The published workflow and credentials were unchanged.

## RAG response investigation — 22 November 2026

The requested model remains `openrouter/free`. Its live catalog advertises tools, tool choice and structured outputs with zero pricing. It is a router, not a fixed underlying model. No demonstrated model incompatibility justifies replacing it.

Isolated reproductions on 20 November exposed two separate failures:

- `transport-repeat.json`: HTTP 200 from `nvidia/nemotron-3.5-lightning:free`, `finish_reason: length`, 1,000 completion tokens, all 1,000 counted as reasoning, no tool call. The combined reasoning/output allowance was exhausted before the required answer.
- `increased-budget.json`: HTTP 200 headers followed by a body-read `TimeoutError` at 20,006 ms. Previously, `r.json().catch(() => null)` discarded body/decode errors and then misreported them as invalid structured output. A cloned response reader can also lose the original error type; the request's abort signal is now authoritative.

The two original n8n HTTP-200 attempts did not retain these details. These reproductions establish real failure mechanisms in the same integration; they do not retroactively establish the precise cause of each historical response.

Changes confined to RAG handling:

- `src/server/recovery-rag.ts`: bounded allowance 1,000 → 4,000 combined tokens; completion deadline 20 → 45 seconds, leaving headroom inside the existing 90-second job lease; preserve transport/JSON failure categories; distinguish truncated output from malformed tools.
- `src/server/recovery-failure.ts`: safe timeout, invalid-JSON and transport classification. No raw model reasoning, keys or response bodies enter operational audit diagnostics.
- `tests/recovery-rag.test.ts`: regressions for aborted bodies, invalid JSON, reasoning-only truncated responses, and lost error types after deadline expiry.

Citation membership, strict output fields, free-only eligibility, zero-price routing, daily quota, three-attempt maximum, 429 backoff, leases and ownership checks are unchanged. n8n workflow, credentials, existing passenger records and historical failed jobs were not changed. Tests and provider reproductions use disposable databases.

Current free-provider rate limiting is external: safe isolated traces captured Ant Digital / Ling on 20 November, and Google AI Studio / Gemma and Baidu / Ernie on 22 November. These explicit 429 messages identify upstream limits; they do not prove incompatibility or missing policy evidence. Requests are spaced by at least the 60-second backoff. No paid fallback or account workaround was enabled.

OpenRouter documents that reasoning consumes the completion allowance and may leave no visible answer: https://openrouter.ai/docs/guides/best-practices/reasoning-tokens .

Verification artifacts: `artifacts/rag-fix/` (safe metadata and synthetic/public policy data only). Review status remains `REVIEW_REQUIRED` / `UNVERIFIED_REFERENCE` even when inference succeeds: matching citation identifiers is not a claim that policy versions or passenger entitlements have received human review.

### Successful isolated runtime verification

On **22 November 2026, 12:35:47 IST**, the final bounded verification attempt succeeded using the unchanged `openrouter/free` selection. The routed model was `nvidia/nemotron-3.5-super-vl:free`; HTTP 200, `finish_reason: tool_calls`, exactly one `prepare_grounded_recovery` call. The provider reported cost zero. Completion took 21,995 ms and 3,536 output/reasoning tokens (3,217 reasoning), directly exceeding both old limits. Total usage including prompt: 8,195 tokens; saved inference latency: 22,156 ms.

All **7 selected citation IDs** matched the retrieved evidence. The disposable database contained one persisted `LLM_COMPLETED` investigation with provenance, job `fc4d006e-1fea-4401-b9c9-e4a079c23665` in `DONE`, and a `RECOVERY_RAG_COMPLETED` audit with run `d44ed6ca-d744-46b4-a828-144ea7404107`. Provider request: `gen-1795331126-XEXuR0j2saoGSFsACgK6`. See `artifacts/rag-fix/final-attempt-3.json`. This verifies the actual backend RAG worker, not a newly executed n8n workflow. Existing matched n8n evidence remains unchanged.

Checks: **187 tests in 16 files**, TypeScript, ESLint, optimized production build, **13/13 isolated Playwright tests**, and `git diff --check` passed. Build/browser tests used a disposable source copy; existing local passenger data was not opened. Logs: `artifacts/rag-fix/checks/`.

To demonstrate: use the existing app and published n8n workflow, start a new synthetic reservation, close the passenger tab, then reopen after delay/cancellation processing and the investigation. Inspect the investigation independently of n8n HTTP success: successful output shows model provenance and review-required evidence; upstream 429s still show a bounded pending retry or exhausted failure. Existing failed jobs remain historical failures and were not reset. No model switch, environment change, production airline action or Stage 5 work was performed.

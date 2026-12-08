# Stage 4.5 demonstration follow-up: citations and research results

## What the historical evidence proves

Read-only queries were run against a disposable filesystem copy of the local PGlite database, never a second database process on the original directory. Sanitized evidence is in `artifacts/citation-fix/historical-safe.json`. The development log contained no retained UNSUPPORTED_CITATION details.

Failed job `fd23f47d-c1ab-45a9-912d-d402ae5493db` exhausted three attempts, but they did not all fail for the same reason:

1. HTTP 429 at completion request stage.
2. HTTP 200 headers, then a response-body timeout.
3. HTTP 200, structured output reached citation validation, which reported UNSUPPORTED_CITATION.

The old validator used that last code for both an unknown citation ID and a non-abstaining answer with no applicable citation. The selected IDs, counts and failed model provenance were not retained. It is therefore **not possible to establish the exact historical ID or distinguish those two branches from the available record**. A clause-label mismatch must not be presented as a proven historical fact.

## Pipeline and demonstrated contract defect

`ingestRecoveryCorpus` checks official snapshot hashes and imports immutable draft versions. `retrieveRecoveryEvidence` searches current, non-superseded snapshot passages for cancellation/refund and extraordinary circumstances. `investigateRecovery` deduplicates these passages (at most 16) and supplies them with synthetic case facts to `inferRecovery`. The model must call `prepare_grounded_recovery`; the server parses its strict fields, checks each selected passage against the supplied evidence, and persists only accepted output through the fenced RAG worker transaction.

The original tool schema allowed arbitrary strings for citation fields. The context contained distinct identifiers: a passage `id` such as `m4-...-p1-c1`, a document `version_id`, and a clause label. Only the passage ID is valid. The schema did not enumerate that allowed set, even though post-validation required it. Tests reproduce rejection of clause labels, version IDs, invented strings and whitespace-altered IDs. This establishes a contract gap and its failure mechanisms, not the missing historical model output.

The schema now enumerates exactly the supplied passage IDs. The prompt explicitly distinguishes those IDs from clause labels and version IDs and directs abstention when there is no supported applicable passage. Independent server validation remains mandatory; no fuzzy matching, inferred citation substitution or evidence promotion occurs. Missing applicable selection now has a separate error code. Failed selection diagnostics contain counts only (supplied, selected, unknown, clause/version matches and missing-applicable flag); raw model output and rejected strings are not logged. Prompt provenance is `recovery-extractive-v2-enumerated-citations`.

## Live verification versus fixtures

An isolated initial live probe returned HTTP 429. After backoff and the contract change, a real free-only worker run succeeded using `nvidia/nemotron-3-ultra-550b-a55b:free`: 9 supplied passages, 4 selected IDs, all 4 exact matches, one persisted investigation, 6,548 total tokens, 33,033 ms saved latency. Provider request `gen-1795353645-ZzC0r5ExbPXkex1Cq8mp`. Evidence: `artifacts/citation-fix/enum-after.json`.

The saved result remains REVIEW_REQUIRED and its passages UNVERIFIED_REFERENCE. Successful identifier validation does not establish entitlement, legal applicability or review of amendments. Free-provider rate limiting/timeouts can still occur. No additional SerpApi request was made. Browser research cards use explicit fixtures, not fresh live inventory. No new live n8n execution is claimed; its endpoint/workflow contract is unchanged.

## Explicit retry without a duplicate case

An authenticated passenger can expand the failed investigation, approve up to three further attempts and click **Retry policy investigation**. This queues the existing failed RECOVERY_RAG job, preserving the same session/trip/case and prior audit records. It does not execute an airline action or create another recovery case.

The endpoint checks same origin, session authentication, request schema/approval, membership and job/session ownership. It atomically requires FAILED status and the exact displayed failure timestamp, rejects already-persisted results, and writes a retry audit before the scheduler processes the job. Concurrent or stale submissions cannot reset an active or completed job. Daily free quota, per-batch three-attempt maximum, backoff, leases and worker fencing remain unchanged. No historical job was automatically reset during this work.

## Passenger research UX

Matching results appear first. Results with preference/evidence warnings are inside a collapsed alternatives section, with a compact comparison of airline, total price, local departure, duration, stops and warnings. No-window-match guidance appears before those alternatives. **Revise departure preference** fills an editable conversation draft; it makes no model or SerpApi request. The traveler sends, confirms and explicitly searches when ready. Provider picks are not described as personally optimal recommendations.

Ranking preserves budget/currency checks and additionally rejects wrong route/date and disconnected itinerary results. Unknown prices cannot satisfy hard budgets. Historical results without warning metadata are treated as needing review, not promoted as fully matching.

## Changed source files

- `src/server/recovery-rag.ts`: enum-constrained tool schema, explicit identifier prompt, strict validation and separate missing-selection category.
- `src/server/recovery-failure.ts`, `recovery-rag-worker.ts`: count-only diagnostics and transactional explicit retry.
- `src/server/synthetic.ts`, `src/app/api/passenger/[...path]/route.ts`: failed-job identifier and authenticated retry interface.
- `src/server/providers/serpapi.ts`: route/date/connection safeguards.
- `src/components/flight-planning.tsx`, `passenger.tsx`, `passenger.module.css`: matching/alternative grouping, comparison, revision draft and retry consent.
- Regression/browser tests and documentation.

No migrations, secret changes, database reset, provider activation, n8n edits or Stage 5 work.

## Manual walkthrough

1. Reopen the existing passenger conversation; its reservation and recovery case remain saved.
2. Expand **Policy evidence and investigation details**. If FAILED, read the retry explanation, check explicit approval, and click **Retry policy investigation** once. Keep the application and existing n8n scheduler running.
3. Observe PENDING/RUNNING and then a validated result or explicit failure. Free-provider failures are still possible. Successful output retains its model provenance and review-required labels.
4. Open the saved research results. When no departure-window matches exist, inspect the explanation and collapsed alternatives. Expand the comparison only when useful.
5. Choose **Revise departure preference**, edit the draft as desired, send and confirm. No search runs until you explicitly press **Search Google Flights**.

## Final checks

- **197 tests / 16 files passed**, including exact/unknown/format-mismatched citations, abstention, missing evidence, model failures, exhausted retries, concurrent explicit replay, cross-user denial, preserved failure audits and one-case/one-investigation persistence.
- **16/16 isolated Playwright tests passed**, including the closed-browser synthetic journey/worker restart, collapsed alternatives, comparison, preference-draft behavior without extra searches, retry API approval/origin checks and the explicit retry checkbox/queued transition (UI fixture).
- TypeScript, ESLint, production build and `git diff --check` passed.
- Browser fixture tests prove UI behavior, not real inventory or a new live n8n execution. The separate free OpenRouter run is actual provider verification, described above.
- Final logs: `artifacts/citation-fix/checks/`. Existing passenger records, historical failed job, n8n configuration, credentials and security policies were not changed or reset.

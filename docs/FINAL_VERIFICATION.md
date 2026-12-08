# Final workflow verification — 17 November 2026

Historical pre-Stage-3 checkpoint: browser-dependent monitoring and backup gaps below were subsequently addressed in [Stage 3](STAGE_3.md). The results here remain the record of that earlier verification.

## Results and count correction

The previous total of **164** was correct, but its breakdown was not. The pre-research/pre-synthetic baseline was **132**, not 143. The subtotal 143 already included 11 synthetic tests: **132 + 11 + 21 = 164**. Adding those 11 again double-counts them.

This verification added three regression tests, so the final result is **167 Vitest tests across 15 files**: 132 earlier tests, 21 research tests, and 14 synthetic tests. Browser tests are a separate suite, not included in that number.

| Check | Final result |
| --- | --- |
| `FREE_PROVIDERS_CONFIRMED=0 npm run check` | TypeScript, ESLint and 167 tests passed |
| `npm run test:e2e:isolated` | Production build and all 13 Chromium tests passed |
| Existing browser coverage | All 12 prior tests retained and passing |
| New browser coverage | Synthetic progression, closed-browser pause, cancellation review and reload persistence |
| Actual SerpApi passenger UI search | HTTP 200, 40 results; visible first card matched provider response |
| `git diff --check` | Passed |

Final isolated browser workspace: `/var/folders/nr/4wnmz14s35q9hpmt8qw960d40000gn/T/triprescue-stage1-4QKLUA`. Tests used disposable databases. The existing local database was not reset or opened by verification processes. Environment files, provider restrictions, origin checks, sessions, RLS and conversation version checks were preserved.

## Actual provider verification

A separate isolated production server received only the configured SerpApi credential. Chromium started a private passenger session, submitted **“from Bengaluru to Delhi on 2026-12-04 any time”**, confirmed the interpreted request, and clicked **Search Google Flights**. No search response was mocked and no direct search API invocation substituted for the UI.

One provider request returned 40 results. The first visible card matched response flight **AI 2810**, **INR 9,865**, source `SERPAPI_FLIGHTS`. This is an observed research snapshot, not a guaranteed current fare, booking or ticket. One route/date does not establish complete route coverage. Upstream cache/billing treatment was not independently verified.

Evidence: `artifacts/verification/serpapi-live-ui.json` and `artifacts/verification/serpapi-live-ui.png`.

## Defects corrected

- **`src/server/synthetic.ts`**: Synthetic start, advance and completion now run inside an ownership-checked transaction with row locking (`ownedSyntheticTransaction`). Cross-traveler completion is rejected; concurrent starts/polls cannot leave orphan trips or duplicate progression audits. Recovery lookup also checks workspace ownership. Cancellation no longer automatically marks the demo completed. Assessment uses the observation's time context.
- **`src/components/flight-planning.tsx`**: Recovery review is restored on reload, including after ending the demo. Polling stops outside ACTIVE state. Copy explicitly identifies browser-driven monitoring and distinguishes provider research from guaranteed availability or booking. Citations show evidence review status.
- **`src/server/synthetic.ts` policy presentation**: A citation is labeled reviewed only when matching active policy/version/clause metadata includes review information and a valid document hash. Otherwise it is `UNVERIFIED_REFERENCE`, the assessment is `REVIEW_REQUIRED`, and missing evidence is explicit. Unsupported guaranteed-outcome wording and a blanket 30-day complaint wait were removed.
- **`tests/synthetic-demo.test.ts`**: Added cross-traveler mutation, concurrent-start/poll, and missing-policy/review regressions. Corrected misleading LLM wording in a test title.
- **`e2e/passenger.spec.ts`**: Added the real-time synthetic browser scenario without mocked API responses.
- **`scripts/test-isolated.mjs`**: Scrubs inherited SerpApi credentials as well as other providers, preventing ordinary isolated suites from accidentally making paid/quota-consuming requests.
- **`src/server/providers/serpapi.ts`**: Corrected an outdated quota comment only; runtime limits were not increased.

`LLM_RECOMMENDATION` was already absent from executable application source on inspection. Synthetic recovery uses deterministic assessment and general guidance; it does not invoke an LLM. Regression coverage now explicitly rejects that misleading label. OpenRouter intake remains unchanged and was not invoked by the separate real SerpApi verification.

## What the synthetic browser test proves

The test starts a fictional reservation, observes DELAYED after approximately 30 seconds, closes the page, waits beyond the cancellation deadline, and verifies that the stored session has not advanced and has no recovery case. Reopening the page resumes polling and produces CANCELLED plus a recovery review. Reloading preserves that review; ending the demo also preserves it.

**Monitoring requires an open passenger page and a running server.** The five-second browser poll advances this scenario. Persisted due events catch up after reopening. No independent background scheduler was demonstrated for this workflow.

The endpoint is **recovery review**, not an executed refund, replacement booking or resolved airline case. Ending the demo stops the demonstration; it does not resolve the recovery case.

## Policy applicability and limits

The [official DGCA disruption CAR](https://www.dgca.gov.in/digigov-portal/Upload?attachId=we1PSlOuQhYdHcwKKrm7ew%3D%3D&flag=iframeAttachView) inspected is Revision 4, dated 25 January 2023, effective 15 February 2023. Its cancellation and delay provisions are relevant to the scenario's subject matter. Entitlement depends on conditions including notice, contact information, cause and applicable exceptions. A fictional reservation creates no actual airline entitlement.

Matching review metadata is necessary evidence tracking, not a legal certification. The isolated default corpus does not establish reviewed, active evidence for these claims, so the UI correctly requires review. This exercise did not certify the latest amendments, validate all passenger facts, or complete a human-reviewed policy benchmark. [Official AirSewa guidance](https://www.civilaviation.gov.in/airsewa) does not substantiate the removed blanket 30-day waiting claim.

## Remaining limitations

1. Synthetic monitoring is browser-driven, as demonstrated above.
2. The synthetic booking button creates a clearly fictional scenario. It is not the separate immutable exact-offer approval workflow. That stronger approval flow exists in the inactive Duffel path; this verification does not claim it is connected to synthetic demo creation.
3. SerpApi supplies research results and Google Flights research links. An offer-specific verified booking handoff, order creation, payment and ticket issuance were not demonstrated or enabled.
4. Research uses the existing 30-minute application cache and limits of 80 requests per calendar month and 10 per minute. These are application limits, not proof of the provider account's remaining quota or billing-cycle alignment.
5. Policy guidance remains review-required when reviewed source evidence or applicability facts are missing. Recovery recommendations are deterministic, not LLM-generated.
6. The backup export allowlist currently omits the newer `passenger_serpapi_searches` and `synthetic_demo_sessions` tables. Existing records were preserved, but full backup/restore coverage of these new records is not claimed.
7. This was local/disposable Chromium verification, not hosted deployment, all-browser testing, independent background monitoring, or a production-readiness certification.

## Simple browser demonstration

1. Restart the local application normally after pulling in these changes; preserve the database and existing browser cookies. Open the passenger home page. Use a new conversation if the current one already has a synthetic demo.
2. Enter a future-date request, for example **“from Bengaluru to Delhi on 2026-12-04 any time”** while that date is still future. Review and confirm the structured requirements.
3. Click **Search Google Flights**. With the configured key and quota available, inspect provider-labeled cards and their price, schedule and stops. A research link is not a booking confirmation. Repeated uncached searches can consume quota.
4. Separately click **Enter Synthetic Booking Demo**. Read the fictional-data notice; this does not book a displayed SerpApi flight.
5. Leave the page open. Expect a delay around 30 seconds and cancellation/recovery review around 60 seconds, plus polling/network latency.
6. Inspect deterministic recommendations, missing evidence and citation review labels. Reload and confirm the review remains. **End Demo** stops the scenario without claiming airline action or case resolution.
7. To demonstrate the monitoring limitation, start a new scenario and close its page before cancellation. Reopen later: progression catches up only when polling resumes.

# Stage 4.5 — Connected passenger workflow

## What changed

Confirmed travel requirements now initialize the fictional reservation under the existing ownership-checked transaction. The reservation JSON stores a snapshot of the route, date, passenger count, cabin, budget, timing, nonstop and baggage preferences. The trip uses that route/date and budget. Later conversation edits do not silently rewrite the journey. Partial unconfirmed requirements must be confirmed first; an entirely empty conversation retains the standalone demo for compatibility. Existing records without a requirements snapshot remain readable. No migration was necessary.

The simulation uses fictional airlines, flight numbers, fares and identifiers. Requested timing selects a fictional local departure time; same-day times are not placed before the current time. Preferences are context, not proof of baggage allowance or a provider fare. Return journeys remain unsupported by the existing search validator. Simulated delay/cancellation still occur approximately 30/60 seconds after creation, independent of the requested travel date. This is an accelerated demonstration, not live disruption monitoring.

Flight cards no longer show an unqualified “Best” badge. Google’s provider pick is explicitly qualified. Timing and nonstop mismatches and unverified checked baggage are visible warnings. The results list explains when every returned option misses the departure window. Currency mismatches are excluded alongside existing strict/inclusive budget checks. Unknown prices cannot satisfy a budget. Old search results are marked when requirements change. No real research result is passed into the synthetic reservation generator.

Recovery starts with a simple simulated cancellation explanation and three next steps: contact the airline, investigate alternatives, and review refund options. It states which steps require the traveler, airline or seller and that nothing has been submitted. Policy citations, missing facts, inference metadata, suggestions and activity logs remain accessible in expandable sections. REVIEW_REQUIRED and UNVERIFIED_REFERENCE protections remain intact.

## Intake fallback diagnosis

An isolated synthetic intake request using the existing configuration returned HTTP 200, followed by a body-read TimeoutError at 20,006 ms. Previously the generic fallback discarded that distinction. This proves a current timeout mechanism, not the cause of every historical fallback.

The intake completion deadline is now 45 seconds. The 1,800-token intake budget, free-only model gate, one-call-per-message behavior and deterministic validation are unchanged. Safe diagnostics distinguish HTTP rate/access failures, body timeout, invalid JSON, missing/malformed tools, truncated output, app quota and eligibility failure. Only codes/stage/status are saved in conversation state and the existing intake audit; raw response bodies and keys are not saved. The limited local fallback remains available.

A subsequent real request succeeded using `baidu/ernie-5.5-flash-preview:free`, one `update_travel_intent` tool call, 1,533 total tokens and 8,929 ms saved latency. Safe artifacts: `artifacts/stage45/intake-before.json` and `intake-after.json`. This was synthetic test text, not an existing passenger conversation. The router may choose different free models; rate limits, timeouts and invalid output remain possible. No model switch or credential changes were made.

## Files changed in this stage

- `src/server/synthetic.ts`: confirmed snapshot and fictional journey initialization.
- `src/server/providers/serpapi.ts`: preference warnings and currency constraint.
- `src/components/flight-planning.tsx`: qualified recommendations, stale-search notice, connected journey context, accessible expandable recovery details and passenger next steps.
- `src/server/openrouter.ts`: evidence-backed intake timeout fix and safe failure diagnostics.
- `src/domain/travel-intent.ts`: optional persisted diagnostic type.
- `tests/synthetic-demo.test.ts`, `tests/serpapi.test.ts`, `tests/openrouter.test.ts`: integration, constraints, isolation and fallback regressions.
- `e2e/passenger.spec.ts`: confirmed journey through browser closure/worker restart and fixture-only recommendation UI checks.
- This report and `docs/VALIDATION.md`: verification and limitations.

## Demonstration

1. Keep the application server and your existing n8n workflow running. Avoid a second CLI scheduler during normal n8n demonstrations.
2. Start a private demo. Enter “Find a flight from Bengaluru to Mumbai next Friday evening under ₹5,000, nonstop.” Review the interpreted local date and confirm the requirements.
3. Search Google Flights if configured. Review price/time warnings and source freshness. External research is not a reservation, ticket or guaranteed price. If you change requirements, confirm and search again.
4. Choose “Enter Synthetic Booking Demo.” Confirm the fictional route/date match your request. Research cards do not become airline orders. The reservation retains the original snapshot if you later edit your conversation.
5. Close the tab. With server and n8n running, expect simulated delay after about 30 seconds and cancellation after about 60 seconds, subject to scheduler ticks. Recovery inference may take longer or encounter a free-provider failure.
6. Reopen. Read the cancellation explanation and next steps first. Expand “Policy evidence and investigation details” for reviewed/unverified labels, citations and model status. Expand the activity timeline for saved events. Success requires a saved validated investigation; n8n HTTP success alone is not evidence of LLM success.

## Boundaries

No real booking, payments, refund submission, airline messaging or real flight-status monitoring. SerpApi research remains separate from synthetic events. No new agents, migrations, provider activation, database reset or changes to the published n8n workflow. Policy evidence still needs human review. No new live n8n execution or SerpApi search is claimed for this stage; browser provider cards use explicit test fixtures, and worker/API compatibility is exercised in isolation.

## Final verification results

- TypeScript and ESLint passed on the final source.
- **193 automated tests across 16 files passed.**
- Optimized production build and **14/14 isolated Playwright tests passed** on the final source/test fixture.
- The complete confirmed BLR–BOM journey was verified with a closed passenger tab, simulated delay/cancellation, worker restart, a single recovery case, retained requirement snapshot and expandable recovery evidence. Cross-user and cross-origin denial checks remain passing.
- The recommendation UI test uses explicitly synthetic provider-card fixtures; it verifies the no-window-match explanation and qualified provider pick without spending SerpApi quota.
- The initial new UI test fixture accidentally replaced the whole config response, omitting the local-demo permission flag. It was corrected to merge with the actual config. No authentication or origin checks were weakened. The complete suite then passed.
- n8n compatibility: existing authenticated `/api/v1/worker/run` endpoint and durable job contract are unchanged and exercised by the isolated browser/worker scenario. Published n8n workflow and credentials were not altered; no fresh live n8n execution is claimed in this stage.
- `git diff --check` passed. Existing `.triprescue` data was not opened by the test processes. Logs are under `artifacts/stage45/checks/`.

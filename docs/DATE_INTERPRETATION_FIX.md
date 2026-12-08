# Weekday / model date consistency repair — 17 November 2026

## Evidence and root cause

The documented local resolver already computes `next Friday` as **2026-11-27** when the Asia/Kolkata reference date is 2026-11-17: three days to the coming Friday, plus seven days for `next`. November 21 is Saturday.

The OpenRouter path in `src/server/openrouter.ts::inferIntent` previously accepted the model's entire `args.intent`, including dates. It did not call the deterministic resolver used by the local parser. `validateIntent` checked valid calendar dates, past dates and supported trip constraints, but not the relationship between the user's weekday expression and the model's date. A stale Saturday from conversation context or an incorrect model calculation could therefore pass. `changeConversation` persisted that supplied state; it did not independently calculate the date.

A regression was run **before** the fix with a prior Saturday conversation, the exact reported request, and an isolated OpenRouter response containing `2026-11-21`. It failed with “expected 2026-11-21 to be 2026-11-27,” proving the acceptance bug. No actual inference was needed or requested for this reproduction. The available development log did not contain the original model output; audit logs intentionally omit raw prompts/responses. Consequently this repair does not claim to establish whether the original model copied old state or miscalculated independently.

## Changes

- `src/domain/travel-intent.ts`: shared `reconcileDates` deterministically resolves supported relative/weekday/ISO date expressions for both local and model paths. Dates not mentioned in a correction are preserved. Date corrections such as “to this Sunday” no longer clear the destination airport.
- Contradictory weekday/calendar combinations, multiple alternatives and negated dates require clarification; they cannot produce a ready-to-search request. An unrelated budget edit does not remove a date clarification.
- Per-field `dateEvidence` records the expression and its original local reference date in existing conversation JSON. Subsequent edits and reloads do not reinterpret old relative expressions using a new day's clock. Outbound and return expressions are handled separately.
- `validateDateConsistency`, called by `searchRequest`, checks persisted date evidence before confirmation/search/checkout. Older records without evidence receive a weekday consistency check against conversation history, without rewriting records or guessing an unavailable historical reference date. For an older mismatching record, restate the date before confirming.
- `src/server/openrouter.ts`: model output passes through the shared date reconciliation before validation/persistence. Other extracted fields still come from the model. Pending fields reflect the merged state.
- `tests/travel-intent.test.ts`, `tests/openrouter.test.ts`, `tests/passenger.test.ts`: exact reproduction, different relative expressions, this/next semantics, local midnight, year rollover, corrections, conflicting dates, model hallucinated/stale dates, outbound/return separation, saved-state mismatch checks, session reload and confirmation on a later day.

No migrations, environment changes, security changes, provider activation, real bookings or user database modifications were performed. Existing JSON records remain readable; no database reset is needed.

## Manual verification

Restart your own local server normally, retaining the browser session. On a November 17, 2026 local reference date, send the reported request again (or correct the existing conversation with “departure next Friday”). Expect November 27, 2026, evening, BLR–DEL, ₹7,000 and nonstop preference. Reload and check that the date persists. Changing only the budget must not change the date. On another reference date, use the documented rule relative to that actual local date, or explicitly say `departure 2026-11-27` to check the saved trip.

Try `next Friday 2026-11-21`: the application must ask for clarification and prevent confirmation/search. Correct to a consistent future date to proceed. Existing bookings and monitoring behavior are unchanged.

## Verification

- Before-fix reproduction failed with the exact observed Saturday value.
- Final `FREE_PROVIDERS_CONFIRMED=0 npm run check`: TypeScript, ESLint and **132 tests across 13 files passed**.
- Final `npm run test:e2e:isolated`: optimized production build and **12 Chromium tests passed** in disposable workspace `triprescue-stage1-vxNCMg` on port 3109. Existing database and external providers were not used.
- `git diff --check` passed. Date-specific model regressions used synthetic HTTP responses; this is not a new live-inference benchmark.

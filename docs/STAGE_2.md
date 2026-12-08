# TripRescue Stage 2 — planning, test search and approved test orders

Implemented 17 November 2026. Stage 3 monitoring has **not** been started. This remains a loopback-only, synthetic passenger evaluation; it is not a production booking platform.

## What a beginner should understand

The conversation creates a structured travel request. If configured, OpenRouter interprets the message through one restricted tool call; otherwise the visible local parser extracts supported phrases. The server still checks the date, airports, budget, supported trip type and ownership. A model cannot execute a booking, return flight inventory, or decide passenger rights.

Once you confirm the request, the search button executes the requested flight-search tool against Duffel's test API. Results come from that API alone. An empty response stays empty. The application never switches to invented flights when a provider fails.

Selecting an offer refreshes it. You choose one of two fixed fictional adults rather than typing real identity or contact information. The review shows the itinerary, price, baggage and supplied conditions. Checking the approval box and pressing the booking button records an immutable approval. The server refreshes again and refuses any changed price or terms. Only then can it submit a test-balance order. It retrieves the order before displaying a verified sandbox result. A test document or reference is never described as a real airline ticket.

If the provider might have accepted an order but the response is lost, the durable attempt remains unresolved. “Reconcile existing attempt” looks up the order; it does not repeat the purchase request. No result found is **not** proof that nothing was booked, so the attempt stays unresolved for manual investigation.

## Actual configuration and evidence

At implementation time `OPENROUTER_API_KEY` and `DUFFEL_ACCESS_TOKEN` were absent, `OPENROUTER_MODEL` was unset, and `FREE_PROVIDERS_CONFIRMED=0`. No environment values were changed, accounts registered, or external inference/booking activated.

| Capability | Implemented behavior | Verified in this environment |
| --- | --- | --- |
| Local intent correction | Deterministic parser, persisted conversation and version | Real local database/browser tests |
| OpenRouter inference | Server-only adapter, catalog eligibility check, one structured tool call, Zod, fallback | Synthetic HTTP fixtures; **no actual inference** |
| Duffel search/refresh | Test-token adapter and normalized provider offers | Isolated provider fixtures; **actual sandbox access/India coverage unverified** |
| Approved order | Immutable approval, durable attempt, test-balance POST, verification and reconciliation | Database integration + HTTP fixtures; **no provider order created** |
| Browser booking flow | Review, checkbox, unresolved/reconciled states | Explicit synthetic browser response fixtures; not a provider integration smoke test |
| Production search/orders/ticket issuance | Not supported | Disabled; no production credentials accepted |
| Passenger monitoring | Verified sandbox itinerary stored with `PREPARED_NOT_ACTIVE` | No monitoring job or schedule created |
| Recovery, voice and sales | Earlier agency modules preserved | No new passenger implementation or newly deployed agent claimed |

No runtime fixture fallback or fictional availability exists in the application. Test fixtures are contained in the test suites.

## Correction bug

The parser's budget pattern accepted “budget of” and “budget is,” but not “budget to.” Running the exact original request and correction reproduced `destination=DEL, budget=5000`. The fix accepts “budget to” and changes strictness only when an explicit comparator appears. Thus changing the amount preserves “less than,” while “up to ₹6,000” deliberately changes it to an inclusive limit. A budget-only “to ₹6,000” is also excluded from airport parsing.

Unit, database-session reload and browser refresh regressions cover this. Earlier tests used “under INR 6k,” which already matched the pattern; they did not exercise the reported wording. This is separate from the earlier audit-policy HTTP 500 fixed by migration 006.

## Configure OpenRouter — optional, server only

Preserve your existing `.env.local`; do not replace it with the example. Add keys locally only when you have verified free access and agreed to send fictional travel details. Never use `NEXT_PUBLIC_` for a key.

```dotenv
OPENROUTER_API_KEY=<your server-only key>
OPENROUTER_MODEL=openrouter/free
FREE_PROVIDERS_CONFIRMED=1
```

The existing global flag enables other configured free integrations too: review the existing configuration before setting it. It was left at zero during this work.

The official [OpenRouter model catalog](https://openrouter.ai/api/v1/models) advertised `openrouter/free` with zero prompt/completion price and support for tools, tool choice and structured outputs when researched. This is a routing model, not a pinned underlying model. The returned model name is recorded when available; no fixed model or successful inference is claimed. A configured `:free` model is also accepted only if the current catalog confirms those capabilities and zero pricing.

The adapter uses the [OpenAI-compatible tool interface](https://openrouter.ai/docs/guides/features/tool-calling), strict JSON-schema tool arguments and local Zod validation. [Provider routing](https://openrouter.ai/docs/guides/routing/provider-selection) requires supported parameters, disables provider fallback and caps prompt/completion/request pricing at zero. Catalog lookup has an 8-second timeout; inference has 20 seconds, at most 1,800 output tokens and one allowlisted tool invocation. The database reserves at most 20 intent attempts per UTC day. Exhaustion, invalid output, unsupported configuration or network errors use visibly identified local rules. There is no paid fallback.

A successful `update_travel_intent` tool call returns structured intent and requests a search handoff. Deterministic validation and traveler confirmation gate the actual `search_flights` service. The model does not invent results or autonomously submit an order. Free-text model explanations are not used as fare or entitlement claims. Metadata-only audit details include interpretation mode, reported model/tokens, latency and tool name on saved turns; raw prompts and passenger details are not added to audit logs. Usage is a call cap plus per-call output cap, not a claimed measured cost or SLA. Free-route availability can change; runtime checks fail closed.

## Configure Duffel test access — optional

In an existing authorized Duffel account, use Developer test mode and obtain a testing token. Do not activate live mode, billing, production balances or real payment instruments. [Duffel's test-mode documentation](https://duffel.com/docs/api/overview/test-mode) distinguishes test resources from live resources and identifies testing tokens by `duffel_test_`.

```dotenv
DUFFEL_ACCESS_TOKEN=<duffel_test_...>
FREE_PROVIDERS_CONFIRMED=1
```

No token was available for testing. Account permissions, test balance, successful order creation and Indian routes must still be verified with the account. Live tokens are rejected by both configuration and adapter construction. API requests use fixed Duffel URLs and version `v2`, with bounded timeouts. Search is limited to 40 requests per UTC day; the passenger API retains its shared rate limiting. No payment card is collected or stored.

Endpoints used: `POST /air/offer_requests`, `GET /air/offers/{id}`, `POST /air/orders` with `type=instant` and test balance, `GET /air/orders/{id}`, and `GET /air/orders?offer_id=...` for reconciliation. [Order documentation](https://duffel.com/docs/api/orders) and [response handling](https://duffel.com/docs/api/overview/response-handling) inform the retrieval and uncertainty handling. An HTTP 202, timeout, malformed order, retrieval failure or uncertain response never triggers an automatic second order POST.

[Documented test scenarios](https://duffel.com/docs/api/overview/test-your-integration) include PVD–RAI (no offers), LHR–DXB (connections) and STN–LHR (timeout). These are provider integration scenarios, **not supported passenger routes in this domestic slice**. The adapter can be tested with them separately; no claim is made that BLR–BOM will produce a particular fare, currency or baggage allowance.

## Run and demonstrate

Keep the existing browser session and database. Stop your own development server normally, then restart so the additive migration 007 is applied by the local migration runner. Do not delete `.triprescue`, clear cookies, or run a reset.

```sh
cd /path/to/TripRescue
npm run dev
```

Open `http://127.0.0.1:3000`. A production-mode alternative, after stopping the development server, is:

```sh
npm run build
npm run start
```

1. Start or keep the private demo session. Send the original Bengaluru–Mumbai Saturday morning request under ₹5,000.
2. Send “Change my destination to Delhi and my budget to ₹6,000.” Check DEL and **Less than ₹6,000**, with the other facts unchanged. Refresh the browser and check persistence.
3. If Saturday morning has passed, correct to a future ISO date. The app uses Asia/Kolkata for relative dates. Confirm the requirements.
4. Without credentials, search must display a clear provider-disabled error and no fabricated offers. This is the expected complete demonstration available in the current configuration.
5. With authorized free OpenRouter settings, send a new fictional request. Verify the per-message status says OpenRouter inference and reports a model; if fallback appears, do not describe that turn as LLM inference.
6. With authorized Duffel test settings, click **Search Duffel test flights**. Empty results are legitimate. A restrictive INR budget may exclude non-INR or expensive test offers; explicitly change to “any time, remove budget” if appropriate. The application never invents currency conversion.
7. Compare API-supplied total, segments, local times, duration, baggage and conditions. Choose Avery Example or Robin Example; select and refresh an offer.
8. Review the refreshed exact details. Check the explicit approval box. Press **Create approved test order**. If anything changed, refresh/select again and approve the new snapshot.
9. Check the retrieved sandbox result and provider reference. It must say **NOT a real ticket**. If unresolved, use reconciliation and retain the attempt; do not try to defeat duplicate protection by creating another checkout.
10. Reload to see persisted attempts. The saved itinerary says monitoring is not active. Stop here; Stage 3 is not implemented.

A provider-free demonstration of the booking controls exists in the automated browser test named “synthetic browser fixtures exercise offer review, explicit approval and unresolved reconciliation UI.” Its responses are explicitly test fixtures. It is not evidence of a successful Duffel booking.

```sh
FREE_PROVIDERS_CONFIRMED=0 npm run check
npm run test:e2e:isolated
```

The isolated runner copies source to a temporary directory, strips provider credentials (including OpenRouter), uses its own PGlite database, builds production output and runs Chromium on port 3109. It never opens the existing local database. Test results and screenshots copy to ignored `artifacts/stage1/` (legacy artifact directory name).

## Components, ownership and APIs

```mermaid
flowchart TD
  UI[Passenger conversation and offer review] --> API[Passenger API: session, origin and ownership checks]
  API --> Intent[Intent service and deterministic validation]
  Intent --> Local[Explicit local fallback]
  Intent --> OR[OpenRouter: one restricted intent tool]
  API --> Search[Search and offer comparison]
  Search --> Duffel[Duffel TEST API]
  API --> Booking[Refresh / immutable approval / durable attempt]
  Booking --> Duffel
  Booking --> Reconcile[Retrieve and reconcile existing order]
  Reconcile --> Duffel
  API --> DB[(Postgres / local PGlite with RLS)]
  Intent --> DB
  Booking --> DB
  Reconcile --> DB
  DB --> Future[Prepared itinerary only: monitoring inactive]
```

All passenger routes use the existing session cookie, same-origin mutation checks, loopback restriction and membership-derived actor. Client IDs select resources; they never establish permission. RLS filters records by passenger identity/workspace and composite foreign keys prevent cross-owner links. Existing legacy viewer restrictions remain intact.

| Route | Server function / responsibility |
| --- | --- |
| `POST /api/passenger/message` | `changeConversation` → `interpret`/`inferIntent` or `updateIntent`; network call outside the lock, version rechecked before commit |
| `POST .../confirm` | Confirm the current validated version |
| `POST .../search` | `searchFlights`: owned confirmed request → provider → hard filtering/ranking → persisted search |
| `POST .../checkout` | `prepareCheckout`: own returned offer → refresh → exact immutable quote and fixed synthetic persona |
| `POST .../book` | `approveBooking`: required literal approval + exact hash → locked version check → append-only approval and unique attempt → test order → retrieve |
| `POST .../reconcile` | `reconcileBooking`: retrieve known ID or list by offer; no order POST |
| `GET .../booking-history?id=...` | `bookingHistory`: restore only the current traveler's records |

Migration 007 adds searches, checkouts, immutable approvals and booking attempts, with composite ownership references and RLS. Authenticated roles cannot update/delete checkout or approval payloads. Internal attempt updates require an ownership read and cannot downgrade a confirmed result. A unique offer ID prevents ordering the same offer from different checkouts. A persisted `SUBMITTING` attempt after a crash must be reconciled, not resubmitted. Checkout version is invalidated by any conversation edit. Successful order verification checks test mode, provider ID, synthetic passenger name, itinerary, total/currency, booking reference, cancellation state and payment state.

The exact approved itinerary remains in the checkout record linked through approval and attempt; verified results carry `PREPARED_NOT_ACTIVE`. No legacy trip, monitoring job, airline communication or payment is generated.

## Files changed for this stage

- `src/domain/travel-intent.ts`: correction semantics, recognized-airport validation, inference metadata.
- `src/server/passenger.ts`: optional inference outside database transactions, locked version recheck and metadata audit.
- `src/server/openrouter.ts`: new bounded free-only inference adapter and fallback.
- `src/domain/flight.ts`: normalized offers, fixed synthetic adults, constraint checking and ranking.
- `src/server/providers/duffel.ts`: new test-only provider adapter and verified order retrieval.
- `src/server/booking.ts`: new search, immutable checkout/approval, durable booking/reconciliation service.
- `supabase/migrations/007_passenger_booking.sql`: additive isolated Stage 2 tables/policies.
- `src/app/api/passenger/[...path]/route.ts`: validated Stage 2 endpoints and capability flags.
- `src/components/passenger.tsx`, `src/components/flight-planning.tsx`: truthful inference labels, search, comparison, approval and history UI.
- `src/server/backup.ts`: include new records in portable backup/empty restore while retaining compatibility with older backups.
- `tests/travel-intent.test.ts`, `tests/passenger.test.ts`, `tests/openrouter.test.ts`, `tests/stage2.test.ts`, `e2e/passenger.spec.ts`: correction, providers, approval, uncertainty and isolation regressions.
- `scripts/test-isolated.mjs`: strip OpenRouter settings from disposable verification runs.
- `.env.example`, `README.md`, `docs/STAGE_2.md`, `docs/FACULTY_TRACEABILITY.md`, `docs/VALIDATION.md`: configuration, demonstration and honest evidence.

Pre-existing uncommitted Stage 1 work and the earlier 006 repair were preserved. No packages were installed, environment secrets changed, existing database opened/reset, or destructive migration executed.

## Limits and next approvals

This slice supports one adult, economy, one-way travel between supported Indian airports. Other requests are captured or clarified but cannot be searched/approved. No ancillary purchases, hold orders, multi-city, foreign exchange conversion or real traveler enrollment. Missing baggage/conditions stay unknown; required checked baggage must be verified for every segment. Unsupported international segments, past departures and impossible connection ordering are rejected. Expiry is checked again using elapsed wall-clock time after provider refresh and before submission. Provider/API schema mismatches fail closed and need actual credentialed integration testing.

The planning component combines model extraction with deterministic validation/ranking and human approval. It is not an unrestricted autonomous agent. Monitoring is a future separate component; earlier synthetic observation/case jobs remain unchanged. Recovery uses the earlier policy/case modules and still needs reviewed policy evidence, grounded evaluation and a passenger workflow. Voice and sales remain the earlier partial agency capabilities, not completed streaming voice/CRM agents.

Still required: actual free-provider smoke tests; privacy/security review before real data or hosted enrollment; passenger content retention policy implementation; cloud RLS/deployment validation; scheduled monitoring; reviewed DGCA retrieval and >90% grounding on at least 50 human-reviewed cases; full voice and latency evidence; sales research/CRM; n8n operational evidence; 15 real interviews and 3+ pilots; signatures/team roles, faculty acceptance of B2C scope, pricing/margins, deployment, recording and pitch. See FACULTY_TRACEABILITY.md. No real payment/booking/ticketing integration is authorized.

## Final validation result

`FREE_PROVIDERS_CONFIRMED=0 npm run check` passed TypeScript, ESLint and **114 unit/integration tests across 13 files**. `npm run test:e2e:isolated` passed the optimized production build and **12 Chromium tests**, including the exact correction after reload and the explicitly synthetic booking UI fixture. The final disposable workspace was `triprescue-stage1-A8Hibt`; original local data was not opened. `git diff --check` passed. See VALIDATION.md for evidence and the distinction between fixture coverage and missing credentialed smoke tests.

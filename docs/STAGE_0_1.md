# Stage 0 and Stage 1 delivery

Scope: passenger conversation and validated travel requirements only. Stage 2 search and booking are not implemented or authorized. No external providers, external accounts, billing, payments, bookings, airline messages or cancellations were activated.

## Stage 0: checkpoint and baseline

- The repository initially had no commits or remotes. Local baseline commit: `cd7854e` (`chore: preserve pre-passenger Stage 0 baseline`). Original source files and the faculty PPT were retained. Ignored credentials, databases, backups, dependencies and artifacts were excluded.
- Baseline: TypeScript and ESLint passed; 66 unit/integration tests passed. A production build and all 7 original browser tests passed in a disposable source copy with its own synthetic database.
- Browser startup required permission to bind a loopback port. The initial relocated browser run rejected an incorrect origin; rerunning with the matching temporary APP_ORIGIN passed. No origin protection was disabled.
- No existing `.triprescue` database was opened by verification. Unit tests use disposable in-memory PGlite. The additive passenger migration was tested on disposable databases only.

## Duffel feasibility: documented, not credential-tested

No Duffel test token was found in the checked local configuration or shell, and no Gemini key was available. No authenticated Duffel request was made. Actual account eligibility, Indian-route coverage, offers, test balance and order creation remain **unverified**. This blocks provider smoke testing/Stage 2 activation, not Stage 1 intake.

Official documentation reviewed:

- [Test mode](https://duffel.com/docs/api/overview/test-mode): create a token in Developer test mode; test tokens begin `duffel_test_`. Test and live resources are separate. Duffel Airways is fictional, with artificial schedules/prices. LHR–JFK is the published starter example; use a future date rather than the documentation's old example date.
- [Flights quick start](https://duffel.com/docs/guides/getting-started-with-flights): create an offer request, select an offer, submit required passenger details and create an order. A balance payment must match the offer amount/currency. A test-token/test-balance workflow is the proposed later demonstration; real balance top-ups are not authorized.
- [Test scenarios](https://duffel.com/docs/api/overview/test-your-integration): PVD–RAI exercises no offers; JFK–EWR holds; LHR–DXB connections; STN–LHR timeout. These are documentation findings, not successfully executed tests here.
- [Offers](https://duffel.com/docs/api/offers): retrieve current information and preserve expiry, current prices and services. Missing baggage/conditions remain unknown.
- [Response handling](https://duffel.com/docs/api/overview/response-handling): pending/ambiguous creation needs reconciliation, not automatic resubmission. Generic job retries must not be reused for booking creation.
- [Webhooks](https://duffel.com/docs/api/webhooks): signed, unordered, at-least-once events need authentication and deduplication.
- [Pricing](https://duffel.com/pricing): production carries order/content/search charges. No production costs are approved.

Later user-owned setup: obtain account access yourself, select Developer test mode, create a test token, and keep it server-side in an ignored environment file (proposed Stage 2 variable `DUFFEL_ACCESS_TOKEN`). Never paste it into chat or Git. Do not supply a live token or fund a balance. A separately authorized Stage 2 smoke test must verify environment, search results and booking/reconciliation before support is claimed.

## Delivered passenger behavior

- `/` is the conversation-first passenger interface, with no administrative navigation, flight offers or booking controls.
- Start private demo creates a random synthetic identity, isolated workspace and opaque 256-bit session token. Only its SHA-256 hash is stored. The HTTP-only, SameSite Strict cookie expires after 30 days. Sessions are restricted to a locally configured loopback application. Hosted passenger enrollment is disabled.
- Starting a passenger session clears agency demo cookies. Passenger sessions cannot access legacy APIs/MCP or log into agency operations. Agency pages redirect passengers to `/`. The preserved legacy demo is at `/agency` after ending the passenger session.
- Conversations have ownership checks, database RLS, version checks and metadata-only audit records. An edit invalidates confirmation. Confirmation revalidates the request against current local time.
- The parser is deterministic. It makes **no LLM calls**, even if unrelated AI modules are configured. The interface/API identify `LOCAL_RULES` and `llmInference: false`. There is no claim of general natural-language understanding.
- Supported fields: airports, departure/return dates, INR budget, strict versus inclusive budget limit, time window, adult count, cabin, trip type, nonstop and checked-baggage preferences.
- Visible defaults: one adult, economy, one-way, INR total budget, no time/stop preference. Supported airport directory: BLR, BOM, DEL, MAA, HYD, CCU, COK, PNQ, AMD, GOI and GOX. Goa requires an explicit airport.
- Dates use Asia/Kolkata. “This Saturday” means the next Saturday including today. “Next Saturday” means that occurrence plus seven days. The exact date is always shown. Past/invalid dates and ambiguous numeric formats require correction.
- Time windows: morning 06:00–12:00, afternoon 12:00–17:00, evening 17:00–21:00, night 21:00–24:00 IST. A time window that has already passed today blocks confirmation. Exact clock constraints require clarification.
- Return trips, multiple adults and non-economy cabins are preserved but cannot be confirmed for the first search slice. Children/infants, multi-city, unsupported currencies and ambiguous constraints require correction.
- No flight search executes. A confirmed request explicitly contains `providerSearchExecuted: false`.

## Demonstration

1. Run `npm run dev`; open http://127.0.0.1:3000. The existing local configuration must enable LOCAL_DEMO. Restart an old server if it is still showing the previous interface.
2. Click **Start private demo**. On first database initialization, the existing local migration mechanism applies additive migration 005. It adds tables/policies without removing old records.
3. Enter **Find me a flight from Bengaluru to Mumbai this Saturday morning for less than ₹5,000.**
4. Review BLR → BOM, the exact date, morning, and strict INR budget. If Saturday morning has passed, choose a future date as requested.
5. Try **to Delhi**, **tomorrow**, or **under INR 6k**, then click **Confirm travel requirements**. Open **View structured request**.
6. Refresh to verify persistence. Open incognito or a separate browser profile and start another private demo: it has a separate identity and conversation. Tabs in the same browser profile intentionally share a session.
7. In a new conversation, try **from Bengaluru**, then **Mumbai**, then **tomorrow** to see essential follow-ups.
8. End the session to revoke its token. This does not delete its records. An ended synthetic demo has no account-recovery UI.

## API, persistence and backup

Passenger endpoints: GET `/api/passenger/config`; POST `/session`, `/logout`, `/conversations`, `/message`, `/confirm`; GET `/conversations` (all under `/api/passenger`). Message/confirm require a conversation ID and expected version. Another user's conversation returns 404, missing/expired session 401, origin violations 403, conflicting updates 409.

Migration 005 adds profiles, hashed sessions and owned conversations. Existing memberships are not reclassified. Backup exports include passenger profiles/conversations but exclude session credentials; restored sessions do not regain access. Pre-Stage-1 backups restore with empty passenger tables. No application/database credentials are in Git.

## Verification commands and boundaries

`npm run check`: type checking, lint and disposable unit/database tests.

`npm run test:e2e:isolated`: production build and browser tests in a temporary copy on port 3109. Override E2E_PORT if needed. It excludes `.env.local`, disables providers, does not reuse a running server, and copies test artifacts to ignored `artifacts/stage1/`. Existing dependencies and Chromium are required; the command does not install anything. The original agency tests enter `/agency`; their workflow assertions are preserved.

Final verification passed: TypeScript, lint, 91 unit/integration tests, production build and all 11 browser tests. Desktop/mobile screenshots were inspected. The temporary approval-review quota blocker cleared after its reset time and the normal approved browser run succeeded. See VALIDATION.md for evidence and boundaries.

Not delivered: hosted traveler signup, real LLM intent inference, search integration, booking/payment services, new monitoring/recovery automation, voice, or deployment. Stage 2 requires separate approval.

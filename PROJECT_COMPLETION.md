# TripRescue AI — Academic Project Completion

**Verification date: 27 November 2026 (Asia/Kolkata)**
**Verdict: READY FOR A LOCAL ACADEMIC DEMONSTRATION, with explicit provider fallbacks.** This is an educational prototype, not a production airline service. No submission-blocking application defect was reproduced in this final review. The approved frontend and application behavior were not changed in this pass.

## Problem statement

Travelers must navigate separate flight-search tools, booking information and disruption policies. TripRescue brings travel-request interpretation, provider-backed flight research and a demonstrable disruption-recovery process into one passenger conversation. It helps a traveler understand options and next steps while keeping consequential actions under explicit human control.

## Implemented features

- Private, isolated local demo passenger sessions; saved conversations and structured travel requirements.
- Natural-language intake through OpenRouter, with a clearly labeled deterministic fallback. Dates, budgets, airports and itinerary constraints are validated; travelers review and confirm requirements.
- SerpApi Google Flights research, saved results, comparison, filtering and preference warnings. Missing prices cannot satisfy strict budgets. Research is not a booking or guarantee of availability.
- A separate fictional reservation using the confirmed journey. Simulated events and reservations are explicitly labeled; no real ticket or payment is created.
- Browser-independent synthetic monitoring through an authenticated n8n schedule and durable jobs. Delay/cancellation events open one recovery case, with timeline/audit records and safe duplicate handling.
- Recovery next steps, deterministic assessment, official-document references and bounded OpenRouter evidence selection. Citation validation, missing-fact flags and human-review requirements remain mandatory.
- Sarvam microphone input with consent, editable transcription/English translation, and opt-in assistant playback with stop/mute controls. Voice uses the existing conversation pipeline and cannot authorize actions.
- Existing ocean-blue responsive interface, light/dark themes, keyboard controls, ownership/RLS, origin checks, quotas, retries and audit infrastructure.

## Architecture and technology

```mermaid
flowchart TD
  P[Passenger browser: text or voice draft] --> API[Next.js passenger API: session, origin, ownership and validation]
  API --> INT[Existing travel-intent pipeline]
  INT --> OR[OpenRouter free-model inference or labeled local rules]
  API --> DB[(Local PGlite / PostgreSQL-compatible durable state)]
  API --> SEARCH[SerpApi flight research]
  API --> VOICE[Sarvam STT / TTS: server-side credentials]
  API --> SYN[Separate fictional reservation]
  SYN --> DB
  N[n8n 10-second schedule] --> W[Authenticated worker endpoint]
  W --> DB
  W --> CASE[Simulated disruption and transactional recovery case]
  CASE --> RAG[Versioned DGCA snapshots + Postgres full-text retrieval]
  RAG --> SELECT[OpenRouter evidence selection + strict citation validation]
  SELECT --> DB
  DB --> UI[Passenger timeline, next steps and honest investigation status]
```

The application uses Next.js 16, React, TypeScript, CSS modules/theme variables and Tailwind tooling. Local data persists in PGlite; PostgreSQL/Supabase migration and authentication infrastructure also exists. Local passenger enrollment is a loopback demo, not a verified hosted Supabase passenger deployment. Zod validates API/provider output. n8n runs in Docker with durable storage. Vitest and Playwright provide automated coverage.

The current recovery investigation uses `retrieveRecoveryEvidence` in `src/server/recovery-rag.ts`: PostgreSQL full-text search over versioned official snapshots, followed by validated model evidence selection. Installed Pinecone/LangChain/Gemini or legacy voice/sales modules do not establish active use in this passenger path. Duffel remains inactive. Do not describe the current recovery path as a verified production vector service.

Source anchors: `src/components/passenger.tsx`, `src/components/dashboard/AssistantPage.tsx`, `VoiceControls.tsx`, `RecoveryPage.tsx`; `src/app/api/passenger/[...path]/route.ts`; `src/server/passenger.ts`, `booking.ts`, `synthetic.ts`, `synthetic-worker.ts`, `recovery-rag-worker.ts`, `recovery-rag.ts`, `providers/sarvam.ts`; `automation/n8n/compose.yaml` and `automation/synthetic-monitoring.workflow.json`.

## Verified results: distinguish dates and methods

| Area | Evidence and result | What it does not prove |
|---|---|---|
| Final regression, 27 Nov | TypeScript and ESLint passed; **221/221 tests in 18 files**; isolated production build and **23/23 Playwright tests** passed | External-provider availability or real airline operation |
| Sarvam, live 27 Nov | Exactly **two real calls**. Bulbul v3 returned validated WAV (82,834 bytes). Saaras v4 returned **“Fly from Bengaluru to Mumbai tomorrow.”**, `en-IN`, from that synthetic audio re-encoded as browser WebM | Human microphone acoustics, multilingual recognition quality or measured voice latency |
| Voice browser, fixtures 27 Nov | Consent, permission denial, editable drafts, existing conversation submission, separate confirmation, keyboard recording, playback stop/mute and failure fallback passed | Real audible speaker playback or live Sarvam calls through the passenger UI |
| Current app/n8n, 27 Nov | Dashboard HTTP 200. Existing container running; published workflow active. Executions **8611–8615** succeeded. Execution **8615**, 23:12:33 IST, returned worker run `5a7877dc-430b-45cd-812e-6f11eee4e1d2`, `synthetic: []`, investigation `processed: false` | A new cancellation: this was an authenticated **idle tick**, not newly processed work |
| Flight research, earlier live 24 Nov | Passenger UI made one real SerpApi request and displayed **53 results**, restored after refresh | Current fares or confirmed reservations; no new SerpApi request was needed in this pass |
| OpenRouter intake, earlier live 24 Nov | `nvidia/nemotron-3.5-lightning:free` interpreted BLR–BOM for 8 Dec 2026 | Reliable availability for every later request |
| n8n cancellation, earlier live 24 Nov | Browser closed 10:33:55 IST; execution **5373** completed delay at 10:34:33; **5376** completed cancellation at 10:35:03. Worker run/job IDs match saved DB claim/completion audits. **Exactly one case**, `cea8fa1e-10a3-4ba1-9a2e-04e1fedd15f3` | A fresh 27 Nov incident; the original evidence is preserved rather than relabeled |
| Recovery investigation, earlier live 24 Nov | Final **FAILED**, `OPENROUTER_RATE_LIMITED`: body timeout then two HTTP 429 attempts, executions **5376 / 5381 / 5388**. Zero validated investigation rows for that case | A successful RAG answer for this run; earlier successful investigations do not override this failure |
| Monitoring/recovery regression, 27 Nov | Actual synthetic backend in disposable storage progressed with the tab closed, resumed pending work after worker restart and avoided duplicate case effects | Live airline monitoring; this regression uses a test CLI worker, not new live n8n execution |

Evidence: [final check log](artifacts/completion/check.log), [build/browser log](artifacts/completion/build-and-browser.log), [Sarvam live result](artifacts/completion/sarvam-live.json), [current n8n metadata](artifacts/completion/n8n-current.json), [published workflow and idle worker response](artifacts/completion/n8n-worker-response.json), [earlier database audit](artifacts/functional-completion/database-audit.json), [matched live worker audits](artifacts/functional-completion/matched-worker-evidence.json), [earlier passenger UI result](artifacts/functional-completion/live-passenger.json).

## Recovery failure behavior

Recovery Center preserves the case and deterministic next steps when investigation is pending, skipped or failed. It displays “No validated LLM investigation yet” without claiming inference. HTTP 429 is explained explicitly; timeout and other failures expose the sanitized error code and bounded attempt state. A successful HTTP status alone is never treated as a validated policy answer.

Permanent invalid evidence stops immediately; transient failures have bounded retries and backoff. Explicit passenger retry respects ownership, approval and cooldown and reuses the case/job. `REVIEW_REQUIRED` and `UNVERIFIED_REFERENCE` remain visible. Model-selected passages are not verified legal entitlements. Current source review and regression coverage found no defect requiring an application change.

## Cost, privacy and operational limitations

Sarvam's existing server key and free-credit confirmation were configured for this check. We used those authorized settings for two short calls, without account registration, credit purchase, billing activation or a paid fallback. The account balance/invoice was not independently audited; the configuration is the operator's free-credit attestation. No raw audio was retained, and credentials were never printed. Official pricing still advertises ₹100 signup credits, STT ₹0.49/minute and Bulbul v3 ₹3/1,000 characters before GST; credits are finite, not a recurring allowance. [Official pricing](https://docs.sarvam.ai/api/getting-started/pricing).

The Sarvam check is an adapter-level synthetic-audio test, not a live human voice demonstration. Normal passenger speech endpoints retain the existing shared 20-attempt cap, session/origin/ownership checks and consent requirements. No cap, credential or database record was reset.

Keep the Mac awake, application and Docker/n8n running. Free providers can time out, rate-limit or exhaust quota. No real booking, payment, cancellation, refund submission or airline messaging is supported. DGCA source review/amendment/applicability and the fixed human-reviewed grounding benchmark are not certified complete. The 15 interviews, 3+ pilot users, three deployed agents and other faculty deliverables are not established by this software verification; use genuine evidence if your submission rubric requires them. This report certifies the narrow local demonstration, not every historical faculty target.

## Exact startup and demonstration

1. Preserve `.env.local` and `.triprescue/db`. Do not run migrations, seeds, resets or two app instances for the demonstration. The existing app responded at port 3000 during this review; an attempted additional start was refused by the Next.js lock, so the existing process was preserved.
2. If the app is stopped:

   ```sh
   cd /path/to/TripRescue
   npm run dev
   ```

3. If Docker/n8n is stopped, start Docker Desktop, wait until ready, then:

   ```sh
   docker compose -f automation/n8n/compose.yaml up -d
   ```

   Preserve Docker host networking and the existing header credential. Open `http://localhost:5678`; use published workflow `rIOnQw2hPSl7Lqfh`, version `cf1fd1e9-e702-4087-be25-bdc3b5344d6e`. Do not reimport a duplicate or run a CLI worker alongside its schedule.
4. Open `http://127.0.0.1:3000/dashboard`. Start a private fictional session or reopen the same demo browser session.
5. Enter **“Find a flight from Bengaluru to Mumbai on 8 December 2026, one adult, under ₹7,000, preferably nonstop.”** Update the date if demonstrating after that day. Review interpreted details; explicitly confirm.
6. Optional voice: consent, Start recording, speak a short fictional request, Stop recording, edit the transcript, Use transcript in composer, then Send. Play assistant response is optional and consumes another voice call. Speaking never confirms or approves an action.
7. Explicitly search once in Explore Flights. Explain matching versus alternative results, total prices, timing and warnings. Research results are not tickets.
8. In My Trips, enter the separate Synthetic Booking Demo. Confirm the fictional journey matches the request. Close the passenger tab completely. Keep app/n8n running; delay is due roughly 30 seconds later and cancellation roughly 60 seconds later, plus scheduling/processing time.
9. Reopen the same browser session and Recovery Center. Show cancellation, one case, next steps and the evidence section. Present the actual RAG state, including a failed/pending result if applicable. Do not repeatedly retry during the presentation.
10. If challenged on independence/duplicates, show matched earlier run/job audits and today's passing closed-tab/restart regression. A current idle scheduler execution is only readiness evidence.

For safe reproducibility: `npm run check` and `npm run test:e2e:isolated`. The latter builds and tests a disposable copy with provider secrets removed. See [DEMO_CHECKLIST.md](DEMO_CHECKLIST.md) for presentation fallbacks.

## Changes and essential outstanding work

This pass added only completion documentation, sanitized evidence and `scripts/verify-sarvam-completion.ts` (explicit maximum two-call verification utility). No application feature, frontend redesign, security relaxation, n8n edit or database reset was made. Existing modified/untracked project files were preserved.

**No essential code fix remains for the fallback-ready local demo.** Before presenting, ensure the app/n8n are running and use a future travel date. A live human microphone rehearsal is recommended, not yet claimed verified. If faculty require genuine interviews/pilots, hosted agents or a reviewed grounding benchmark, those submission artifacts must be evidenced separately; do not replace them with generated claims.

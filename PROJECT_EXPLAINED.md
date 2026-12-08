# TripRescue AI explained: a beginner’s guide and implementation audit

**Inspection date:** 16 November 2026, India time.\
**Purpose:** explain the existing implementation, not change it.\
**Main finding:** this is a working educational recovery-case application with real local persistence, deterministic automation, and optional external AI/provider adapters. Launching the application does not automatically activate those external integrations.

## How this audit was performed

I inspected the application routes, React components, domain functions, database migrations, authentication, provider/agent adapters, scripts, n8n exports, tests, evaluation material, project specifications, configuration files, and the actual faculty PPTX. The PPTX has 30 slides; slide 30 has no extracted text. Slide references below refer to its slide positions, not the smaller section numbers printed inside the slides.

For local configuration, I checked flags and whether required credentials were present without printing their values. I did **not** start/restart the application, invoke its API, open its database, run migrations, run tests, submit forms, change environment variables, or call external providers. Some apparently read-only application requests write rate-limit counters or initialize the local database, so I avoided those too. Only this Markdown file was created.

The inspected `.env.local` has `LOCAL_DEMO=1`, `FREE_PROVIDERS_CONFIRMED=0`, and a worker secret. Database/Supabase, Gemini, Pinecone, Groq, Aviationstack, and Amadeus credentials are absent. There are no corresponding overrides in this audit tool’s shell. This makes the **checked local configuration** a local demo with disabled external providers. A running process started with different environment settings, or a separate remote deployment, has not been inspected and could differ. I did not query the policy tables, so I do not claim to know their current row counts or activation state.

[Configuration logic][config] and [database selection][database] are the source of these distinctions. Historical results in [the validation record][validation] belong to the previous implementation run, not to a new test run during this audit.

## 1. The problem and the people using the application

Imagine a travel-agency employee supporting a customer whose flight is cancelled. The employee needs to record what happened, find relevant guidance, collect missing facts, explore alternatives, prepare a request, obtain a decision, and remember to follow up. Usually those steps are spread across airline websites, messages, notes, and spreadsheets.

TripRescue brings those steps into a **recovery case**: a saved work record for a disrupted trip. The application helps organize the response. It does not actually buy another ticket, obtain a refund, contact an airline, or certify a passenger’s compensation entitlement.

The main users are:

| User | What they can do in the current application |
|---|---|
| Administrator (`admin`) | Manage the demo workflow, approve/reject drafts, replay failed jobs, and reset synthetic local trips. Membership provisioning itself is an owner/admin setup task outside the normal dashboard. |
| Operator (`agent_operator`) | Add trips, simulate disruptions, update case facts, prepare/decide proposals, record responses, and close/reopen cases. |
| Viewer (`viewer`) | Inspect workspace information and use reference lookup. Normal trip/case mutations are blocked. Voice transcription has no operator-only role check, but still requires consent and configured Groq access. |
| Prospective agency contact | Use the public `/welcome` page and consent to storing evaluation interest. This is separate from the signed-in agency-onboarding module. |

A **workspace** is an agency’s boundary for private records. An **observation** is a recorded flight-status event. A **job** is saved work waiting to be processed. A **proposal** is the exact draft a human is asked to approve. A **policy assessment** records what the system can and cannot conclude from the facts.

The actual trip model represents one flight segment with flags for connection/codeshare complexity. There is no separate passenger management, ticketing, PNR lookup, or complete multi-leg itinerary model. The seeded trips are synthetic TR101 (BLR–DEL), TR204 (BOM–BLR), and TR308 (HYD–DEL); TR308 deliberately has the connection flag. Their dates are generated when seeded and persist afterward. Restarting or refreshing the dashboard does not move existing departure dates forward.

Evidence: [roles and schemas][types], [local seed fixtures][seed], [membership and write checks][membership], [business canvas][canvas].

## 2. Every page and exactly what it calls

### 2.1 Shared behavior across dashboard pages

The root route renders `Workspace()`. The `[section]` route renders the same component for the eight dashboard sections. `usePathname()` decides which screen to show. These are views over the same backend, not separate applications.

On initial load, `Workspace()` calls `GET /api/v1/config`, then attempts `GET /api/v1/snapshot` when configured. `load()` fetches another snapshot. The `request()` helper sends JSON requests; the `act()` helper submits a mutation and then refreshes the snapshot. There is no interval polling, WebSocket subscription, or automatic browser refresh of case data.

The shared server `handler()` verifies the request/session, identifies the current user through `currentActor()`, applies rate limits, validates inputs, and dispatches the endpoint. For workspace operations, database transactions use `db.as(actor, ...)` and database row-level security.

Evidence: [route entry points][pages], [Workspace/request/load/act/simulate][workspace], [API handler][api], [currentActor][auth], [snapshot][snapshot].

| Shared control | Actual call and backend effect |
|---|---|
| Demo/hosted sign-in | `POST auth/login` → inline handler → local `makeDemoToken()` cookie, or Supabase `auth.signInWithPassword()`. Then `load()` → `snapshot()`. Demo role selection is a local convenience, not real Supabase user registration. |
| Refresh | `GET snapshot` → `snapshot()`. Reads saved workspace records and reranks stored options. **Does not** check an airline, evaluate case facts, or process jobs. |
| Add trip modal | `POST trips` → `createTrip()` → validate and insert a trip, append `TRIP_CREATED`. Times entered in the modal are interpreted as IST. |
| Workspace dropdown | `POST workspaces/select` → inline membership check → workspace cookie. Then reload the snapshot. It cannot add users or grant membership. |
| Sign out | `POST auth/logout` → clear local demo cookie or Supabase `auth.signOut()`. |
| Bell | Navigates to `/approvals`. It does not subscribe to notifications or send alerts. |

All endpoint names in the following tables have the `/api/v1/` prefix unless stated otherwise.

### 2.2 Overview (`/`)

Purpose: show how many trips, open cases, pending proposals, and resolved cases are stored in the selected workspace, plus a short trip/activity list. These are local record counts, including synthetic/test history where present. They do not measure travellers rescued, real airline outcomes, or commercial traction. “Monitored trips” counts stored trips, even if their departure date is in the past.

| Action | Actual call chain |
|---|---|
| View metrics/trips/activity | Shared `load()` → `GET snapshot` → `snapshot()`; count/filter arrays in the browser. |
| Try a cancellation scenario | `simulate(first simulated trip)` → `POST observations` → `ingest()` → `POST jobs/run` → `runOneJob()` → `load()` → navigate to `/cases`. |
| Simulate in a trip row | Same `simulate()` chain, for that row’s trip. |
| View all / next-step links | Browser navigation only; the destination uses the shared snapshot loading behavior. |

The hero BLR–DEL illustration is decorative. The button chooses the first `SIMULATED` trip in the current data, not a hardcoded live airline booking. [Overview controls][overview] and [simulate()][workspace] show this explicitly.

### 2.3 Monitored trips (`/trips`)

Purpose: list stored itineraries, source modes, observation receipt times, and recorded status.

| Action | Actual call chain |
|---|---|
| Search flight/airport | Browser string filtering only; no search API or LLM. |
| Add trip | Shared modal → `createTrip()`. Creating a trip alone does not subscribe it to an airline feed. |
| Simulate | `simulate()` → `ingest()` and one `runOneJob()` call. |
| Check provider status, on a `LIVE` trip | `POST providers/status` → `getTrip()` → `aviationStatus()` → `ingest()`, then snapshot refresh. This endpoint does **not** run the resulting evaluation job. |

There are no dashboard trip-edit, trip-delete, CSV import, or airline reservation lookup controls. The API has a create endpoint, not a full trip CRUD API. Choosing `TEST_DATA` stores that mode but does not automatically fetch Amadeus offers or create disruption observations.

Evidence: [trip page][trips-ui], [TripTable][trip-table], [createTrip][create-trip], [provider adapters][providers].

### 2.4 Recovery cases (`/cases`)

Purpose: inspect a saved case’s flight, assessment, missing facts, alternatives, draft proposal, follow-up, and timeline.

| Control | Backend function or behavior |
|---|---|
| Select a case | Local `selectedCase` state; no dedicated case-fetch request. |
| Save & reassess | `POST cases/evaluate` → `evaluate()` → save `facts`, supersede pending/approved proposals → `evaluateTx()` → `assess()`, `syntheticOptions()`, `rankOptions()`. |
| Read alternatives | Snapshot data from `recovery_options`, filtered/ranked by `snapshot()`/`rankOptions()`. No live inventory search. |
| Edit airline request text | Local text state until saved as a proposal; default draft is a string template in `CaseDetail()`, not an LLM response. |
| Create/replace approval proposal | `POST proposals` → `propose()` → save new version and payload hash, supersede older pending/approved proposals. |
| Approve/reject shown draft | `POST approvals` → `decide()`; same shared `ProposalCard()` as the approvals page. |
| Simulate airline response | `POST cases/transition`, action `SIMULATE_RESPONSE` → `transition()` → mark pending/overdue follow-ups done and append an audit record. No airline request or response is transmitted. |
| Mark resolved / Reopen case | `POST cases/transition`, action `RESOLVE` or `REOPEN` → `transition()`. See section 9 for the evidence distinction. |
| Case report | `GET cases/:id/report` → inline handler using `snapshot()` → JSON containing the case and available timeline. It is not a generated PDF or a submitted complaint. |

The alternatives are informational; no control selects or purchases an offer. Proposals contain message, placeholder recipient, execution mode, and trip ID. They do not bind a selected offer or lock a fare. Snapshot lists for proposals, jobs, logs, leads, etc. are capped at 200 rows each; the report is therefore not an unlimited archive export. On narrower layouts, CSS hides the side case picker; a separate mobile picker is not implemented.

Evidence: [CaseDetail][case-ui], [evaluate/evaluateTx][evaluate], [propose][propose], [decide][decide], [transition][transition], [snapshot][snapshot], [responsive CSS][css].

### 2.5 Approvals (`/approvals`)

Purpose: review the exact text and version awaiting a human decision.

It filters the shared snapshot to `proposals.status === 'PENDING'`. Approve/reject sends proposal ID, version, payload hash, and decision to `POST approvals` → `decide()`. The backend locks relevant rows and rejects an already-decided or changed proposal. One decision record is allowed per proposal/version.

Approval changes the case to `FOLLOW_UP`, creates or resets a 24-hour follow-up, and logs `NO_EXTERNAL_ACTION`. Rejection changes it to `UNDER_REVIEW`. There is no executor that sends an approved message, buys a ticket, or obtains a refund afterward.

Evidence: [ProposalCard][proposal-ui], [decide()][decide], [approval constraints][schema-core].

### 2.6 Policy library (`/policies`)

Purpose: find policy reference clauses for a typed question.

`PolicyExplorer()` → `POST policy/search` → `policySearch()`.

The backend first searches active database policy clauses using PostgreSQL full-text search. With an active corpus and all required Gemini/Pinecone settings, it also embeds the question, searches Pinecone, merges rankings, and asks Gemini to choose existing citation IDs. The displayed substantive reference text comes from the stored clause body. The introductory answer sentence is a template.

If no selected references are available, the function returns `REFERENCE_LOOKUP` and the same three starter references defined in `src/domain/policy.ts`. Seeing those references does not prove the question was answered by an AI model or matched an activated corpus.

**This page’s search is not invoked by case evaluation.** Enabling Gemini does not make `assess()` retrieve documents or write a new case assessment. Search results are not saved back into the case.

Evidence: [PolicyExplorer][policy-ui], [policySearch][policy-search], [starter references and assess()][policy].

### 2.7 Voice assistant (`/voice`)

Purpose: transcribe a consented synthetic audio request or speak a simple workspace summary.

- `VoiceAssistant.record()` uses browser microphone access and `MediaRecorder`. It stops after approximately 60 seconds or the size limit.
- `upload()` sends multipart audio and `consent=yes` to `POST voice/transcribe` → `transcribe()` → Groq transcription API.
- The returned text is displayed in browser state. It does not create a trip/case, invoke policy search, interpret an instruction, or approve an action.
- `speak()` constructs a fixed summary from the current open-case/pending-proposal counts and passes it to browser `speechSynthesis`. It makes no TripRescue backend request and no Gemini call.

The app does not store uploaded recordings or transcripts in its database. Groq still receives the recording when transcription is enabled; `retained:false` describes this app’s behavior, not a promise about the provider. The page has no conversational LLM loop, Vapi calls, ElevenLabs integration, streaming speech-to-text, or interruption-aware conversation. Its latency value measures the transcription portion, not a complete spoken question-to-answer round trip. If browser speech synthesis is unavailable, `speak()` reports an error before constructing the summary, so the fallback is not a full conversational text assistant.

Evidence: [VoiceAssistant][voice-ui], [transcribe()][transcribe].

### 2.8 Agency onboarding (`/sales`)

Purpose: manually enter an inbound agency example, classify it, prepare an unsent discovery draft, and record follow-up.

`SalesPanel()` → `POST leads` → `qualifyLead()`. The input is company, monthly trip volume, and pain description. Without Gemini, it chooses `DISCOVERY_CALL`. With Gemini enabled, the model can choose one of three next steps. **The qualification itself always remains deterministic:** volume at least 20 → `PILOT_CANDIDATE`, otherwise `DISCOVERY`.

The outreach body is always a template. Gemini does not write it freely. A lead row receives a 24-hour follow-up deadline from the database default. “Mark follow-up reviewed” calls `POST leads/followup` → inline handler → update the lead and append `LEAD_FOLLOWUP_REVIEWED` with `NO_EXTERNAL_ACTION`.

There is no CRM enrichment, calendar booking, email delivery, lead crawling, or automatic import of landing-page interest into this page. The public interest table and workspace lead table are different. The sales template currently contains literal escaped `\n` sequences in source, so its visual paragraph formatting should not be confused with generated writing.

Evidence: [SalesPanel][sales-ui], [qualifyLead()][qualify-lead], [lead follow-up schema][schema-options], [API inline handlers][api].

### 2.9 Activity & runs (`/activity`)

Purpose: inspect saved workflow jobs, evaluation/search/transcription measurements, and audit events.

- Initial display: `GET snapshot` → `snapshot()`.
- Run next job: `POST jobs/run` → `runOneJob()`, processing at most one ready job in the selected workspace.
- Admin replay: `POST jobs/replay` → inline handler resets an existing `FAILED` job to `PENDING`, attempts to zero, and records the replay. Replay does not itself execute the job.

An `agent_runs` entry named `POLICY_RULES` is deterministic case evaluation, not proof of an LLM call. This page displays latency and status, not a complete token/cost analytics dashboard. Successful policy searches and transcriptions are recorded; sales calls do not insert an `agent_runs` row, and there is no comprehensive run/error/tool-call tracing for every provider operation.

Evidence: [activity UI][activity-ui], [runOneJob()][jobs], [agent implementation][policy-search], [API][api].

### 2.10 Workspace settings (`/settings`)

Purpose: show current role, static operational disclosures, provider configuration booleans, sign-out, and local demo reset.

`SettingsPanel()` calls `GET integrations` → inline handler → `providerEnabled()` checks. “Configured · unverified” means the flag and one named environment value are present; it does not test the provider. For example, the Amadeus readiness listing checks the client ID, while an actual search also needs its secret. Pinecone search additionally needs an index and an active corpus.

Reset calls `POST demo/reset` → inline local-mode/admin checks → delete synthetic trips in that workspace → record reset → `seed()`. Database cascades remove dependent case records, while audit logs remain. `seed()` inserts its standard trips only if the demo workspace has no trips at all; a surviving live/test trip means the reset need not recreate the three standard fixtures.

The settings page cannot change environment values, connect accounts, edit policies, change roles, invite members, or activate n8n. The displayed “30 days” is the maintenance policy, not proof that a scheduler is currently enforcing it.

Evidence: [SettingsPanel][settings-ui], [configuration gate][config], [reset handler][api], [seed()][seed].

### 2.11 Public landing page (`/welcome`)

Purpose: explain the educational product and collect consented evaluation interest.

`Landing()` automatically attempts `POST landing/view` on mount, storing a simple anonymous view event. Its form calls `POST landing/interest`, which validates agency/email/consent, stores a private `landing_interests` record, and records a new-interest event if the email is new. Duplicate emails receive the same generic success response. No email is sent. There is no payment checkout or automatic agency account provisioning.

There is no dashboard for these landing analytics yet, and no visitor identity, funnel, retention, or thumbs-up feedback analysis. The headline “Built with agency feedback” is marketing text in the component; it is not evidence that interviews occurred. The adjacent paragraph correctly says validation is still ongoing.

Evidence: [Landing][landing], [public inline handlers][api], [landing tables][schema-landing].

## 3. Trace a complete cancellation from event to closure

The normal synthetic demonstration follows this sequence:

1. **Sign in.** A signed local demo cookie identifies your role. `currentActor()` finds your current workspace membership. `database()` uses persistent local PGlite when local demo is enabled and `DATABASE_URL` is absent.
2. **Choose a synthetic trip.** The initial seed provides TR101 BLR–DEL. On an existing workspace, the hero button selects the first currently stored simulated trip. You can use a specific row or add a fresh future trip instead.
3. **Click Simulate.** The UI’s `simulate()` posts trip ID and `CANCELLED` to `observations`. The server supplies the timestamp, a generated event ID if needed, `MockFlightProvider`, and `SIMULATED`. There is no network flight provider or actual provider class instance behind this label.
4. **Record the event transactionally.** `ingest()` checks role/membership, validates mode/source/time, locks the trip, and inserts an observation. Reusing an event ID with the same core evidence is a duplicate; reusing it for another trip/status/mode is an error. Older evidence stays recorded without replacing newer status. Equal-time conflicting status forces review and supersedes proposals.
5. **Create or reuse a case and queue work.** A new disruption updates the trip, creates a case if needed, inserts an `EVALUATE` job, and appends `DISRUPTION_OBSERVED` in the same transaction. There is one case per trip, not a new case for every cancellation event. New disruptive evidence reuses the existing case and moves it back to review, including a previously resolved case.
6. **Process one ready job.** The UI then calls `jobs/run`. `runOneJob()` claims one ready job using a lease token, increments its attempts, and invokes `evaluateTx()`. In a busy workspace that job can be an older job for a different trip; the button does not target the newly inserted job. If the new case is still pending, run queued work from Activity or use the configured worker.
7. **Evaluate using rules.** `evaluateTx()` calls `assess(trip, facts)`. A new case starts with missing notification time, unknown cause, and unknown booking channel. A supported fresh synthetic cancellation therefore normally gets assessment `NEEDS_INFORMATION` and workflow status `NEEDS_INFORMATION`. All `LIVE` trips and unsupported itinerary types go to review. Complete supported facts produce only `POTENTIALLY_APPLICABLE`, never guaranteed compensation.
8. **Generate illustrative alternatives.** `syntheticOptions()` constructs up to three simulated options, with illustrative prices ₹6,200, ₹5,400, and unknown. `rankOptions()` filters unsuitable/expired options and sorts primarily by earliest arrival, then stops, price, and ID. `evaluateTx()` saves the options, assessment, audit record, and deterministic run latency. It does not call Amadeus, Gemini, Pinecone, or DGCA. Snapshot reads rerank saved options but do not regenerate them. Options expire after 15 minutes and can disappear on a later refresh.
9. **Collect facts if appropriate.** Enter notification time, cause, and channel; Save & reassess invokes `evaluate()`. This supersedes earlier pending/approved proposals and reruns the same rules. It does not fetch evidence from the airline. The entered facts remain operator assertions; there is no document-upload/evidence-verification flow.
10. **Prepare the draft.** `CaseDetail()` starts from a template. You can edit it and create a proposal through `propose()`. It stores the exact payload, hash, and incremented version, sets the case to `AWAITING_APPROVAL`, and records `PROPOSAL_CREATED`. Missing policy facts do not block this step because a request can ask the airline for those missing facts.
11. **Record a human decision.** `decide()` checks pending status, version, and hash under locks. Approval inserts an approval record, sets `FOLLOW_UP`, creates a 24-hour follow-up, and records `NO_EXTERNAL_ACTION`. No approved payload is dispatched. Rejection returns the case to `UNDER_REVIEW`.
12. **Record a simulated response.** For a simulated case in `FOLLOW_UP`, a note and `SIMULATE_RESPONSE` mark outstanding follow-ups done and append `SIMULATED_AIRLINE_RESPONSE`. The case remains `FOLLOW_UP`. Repeating it when no pending/overdue follow-up remains is rejected.
13. **Close the case manually.** A note of at least five trimmed characters and `RESOLVE` set status to `RESOLVED`, increment the case version, supersede pending proposals, mark follow-ups done, and append a resolution audit entry. The policy facts and assessment remain unchanged. The original trip can still say `CANCELLED`: closure does not undo the airline event.
14. **Inspect the result.** Snapshot refresh updates the overview counts. The report link returns JSON. Reopen changes workflow status to `UNDER_REVIEW`; you can then correct facts and reassess. New observation ingestion can also move a resolved case back to review.

Source anchors: [ingest()][ingest], [evaluateTx()][evaluate], [runOneJob()][jobs], [assess/ranking/fixtures][policy], [proposal creation][propose], [approval][decide], [closure/response][transition], [full browser scenario source][e2e].

## 4. What the “agents” actually are

The code does not instantiate a general autonomous multi-agent framework. There is no supervisor agent, LangGraph graph, or LLM repeatedly choosing and executing arbitrary tools. The application has specialized functions, deterministic workflows, and two optional Gemini decision points. MCP exposes functions to a possible external client; TripRescue’s own Gemini calls do not call its MCP server.

### 4.1 Passenger-rights / RAG module: `policySearch()`

- **Input:** authenticated workspace and a typed question of 3–1,000 characters through the API.
- **Trigger:** Find references on `/policies`, or an authenticated MCP `search_policy` request.
- **Method:** active-clause PostgreSQL keyword search; optionally Gemini embeddings plus Pinecone semantic search; reciprocal rank fusion; Gemini structured selection of known citation IDs. It does not calculate legal amounts or generate the displayed clause text.
- **Tools/services actually called:** database queries, `reserve()`, `GoogleGenerativeAIEmbeddings.embedQuery()`, Pinecone namespace `.query()`, `ChatGoogleGenerativeAI.withStructuredOutput(...).invoke()`, and `validateCitationSelection()`.
- **Output:** `KEYWORD_REFERENCES`, `HYBRID_AGENT`, or `REFERENCE_LOOKUP`, a template introductory answer, source citations, and a prompt version. Successful runs log latency and available text-model tokens.
- **Current local mode:** no external model calls because the provider flag/credentials are absent. Keyword lookup could still work if a corpus exists; otherwise starter references appear. Database contents were not queried in this audit.

A real model call here is constrained to `{citationIds:[...]}`. An unknown ID is rejected. Selecting a real ID is not itself proof that the selected clause applies correctly; the human-reviewed benchmark is still needed.

Evidence: [policySearch()][policy-search], [retrieval ranking/validation][retrieval], [versioned prompts][prompts].

### 4.2 Voice module: `VoiceAssistant()` and `transcribe()`

- **Input:** consented synthetic recording/upload, or the already-loaded workspace counts for playback.
- **Trigger:** Record/upload, or Read case summary.
- **Method:** Groq Whisper transcription for audio input; a fixed summary template and browser TTS for output. There is no reasoning model between the two.
- **Tools/services:** browser microphone/MediaRecorder, multipart upload, `fetchJson()` to Groq, browser `SpeechSynthesisUtterance`.
- **Output:** transcript text and transcription latency, or spoken count summary. No case mutation or persisted transcript.
- **Current local mode:** transcription inactive; browser speech synthesis is independent of external API credentials and may work if supported by the browser/device.

Evidence: [voice UI][voice-ui] and [transcribe()][transcribe].

### 4.3 Sales/onboarding module: `qualifyLead()`

- **Input:** company alias, monthly trip volume, and pain description.
- **Trigger:** submit the onboarding form. No automatic trigger from the public waitlist.
- **Method:** threshold-based qualification. Optional Gemini selection of `DISCOVERY_CALL`, `WORKFLOW_REVIEW`, or `PILOT_WALKTHROUGH`. Template-based outreach in both modes.
- **Tools/services:** membership/write checks, optional Gemini structured-output call, insert lead, append audit; database default supplies follow-up deadline.
- **Output:** qualification, saved lead, unsent draft, pending follow-up.
- **Current local mode:** deterministic threshold/template behavior. No Gemini, external CRM, calendar, or dispatch.

Evidence: [qualifyLead()][qualify-lead], [sales UI][sales-ui], [prompts][prompts].

### 4.4 Operational components sometimes called agents in the project brief

| Role in the brief | Actual implementation | Inputs, trigger, and output | Method |
|---|---|---|---|
| Flight monitor / disruption triage | `ingest()`, optional `aviationStatus()` | Simulation/API status check supplies an observation; saves evidence, trip status, case, job, audit. | Deterministic validation and database transactions. No ongoing monitoring loop. |
| Policy evaluator | `assess()` via `evaluateTx()` | Job or Save & reassess supplies trip/facts; returns missing-information/review/conditional assessment with static references. | Ordered `if` rules. Separate from RAG. |
| Recovery planner | `syntheticOptions()` and `rankOptions()` | Evaluation produces synthetic candidates, applies preferences, saves ranked options. Snapshot rereads and filters them. | Deterministic fixture generation and sorting. No generative route planning. |
| Case operator / executor | `propose()`, `decide()`, `transition()` | Operator button presses produce versioned drafts, decisions, tasks, response/resolution records. | Deterministic state changes. No external execution tool. |
| Follow-up / reporter | `maintain()`, `operationalReport()` | Worker endpoints, if invoked, mark overdue records, apply retention, return aggregate JSON. | SQL updates and counts. No LLM report writing or email. |
| Policy update watcher | `watchPolicies()` | Manual CLI or configured n8n endpoint fetches two fixed PDF URLs, hashes bytes, and registers drafts. | HTTP fetch and SHA-256 comparison. No autonomous legal interpretation. |

The label `agent_runs` names a telemetry table. It does not mean every row corresponds to intelligence produced by a language model. [Engine][ingest], [policy rules][policy], [maintenance/reporting][maintenance], and [watcher][watcher] provide the implementations.

### 4.5 MCP is a tool interface, not an additional reasoning agent

`/api/mcp` supports initialize, ping, tools/list, and tools/call. It exposes exactly `list_cases`, `case_summary`, and `search_policy`. The first two use `snapshot()`; the third uses `policySearch()`. It has no approval, booking, refund, send, or delete tool. It uses session/origin checks or a verified Supabase bearer token for external clients. “Read-only” means no exposed case-mutating tools; rate limiting and search telemetry can still write administrative records.

Evidence: [MCP route][mcp].

## 5. Real LLM calls, ordinary rules, mock data, and simulation

| Category | Concrete examples | What to say when demonstrating it |
|---|---|---|
| Real LLM inference, conditional | Gemini selects citation IDs in `policySearch()` or a next step in `qualifyLead()`. | “This is an optional model call, only when configured. It is constrained to a small JSON schema.” |
| Real model inference, not conversational reasoning | Gemini text embeddings; Groq Whisper speech transcription. | “These transform text/audio for retrieval/transcription; they do not decide the recovery workflow.” |
| Deterministic application logic | Assessment conditions, volume threshold, rankings, hashes, role checks, retries, state transitions, draft templates. | “Programmed rules produce the same decision for the same relevant inputs/time.” |
| Mock data | Seeded TR flight numbers, synthetic itinerary labels, invented alternative prices and schedules. | “These are educational fixtures, not airline inventory.” |
| Simulation | Manually injecting cancellation and manually recording an airline response. | “This exercises a genuine saved workflow using invented events.” |
| External test data | Amadeus `test.api.amadeus.com` responses, if configured. | “An external test service returned these offers. This is not production availability.” |
| Genuine local infrastructure | Saved Postgres rows, authentication cookies, database constraints, audit records, HTTP requests. | “The data and workflow persistence are real even when the scenario is synthetic.” |
| Real flight data, conditional | Aviationstack LIVE trip checks, if configured and covered. | “Provider receipt is recorded, but upstream freshness is not established by this timestamp.” |

Two especially important boundaries:

1. **Opening a cancellation case does not run Gemini.** `evaluateTx()` calls the static rules and synthetic planner. It does not call `policySearch()` or either external flight-search API.
2. **A generated-looking paragraph can still be a template.** The case explanation, default airline draft, spoken summary, and sales draft are constructed by code. Even in hybrid policy search, the model picks identifiers, while source text is retrieved from Postgres.

`lookInConditions()` is a separate, limited refund-window condition checker used by tests. It is not wired into dashboard case assessment, an API entitlement endpoint, or the worker. The application does not currently offer an operational refund-eligibility/amount calculation through it. Source: [policy helpers][policy], [policy tests][policy-tests], and [API handler][api].

## 6. Faculty PPT requirements: implemented, partial, or missing

“Implemented” below means the named repository capability/artifact exists. It does not mean an external integration has been activated or faculty acceptance has been obtained. “Missing” means no implementation/evidence was found in the inspected project; real-world work done outside this folder is not assessed.

Faculty source: [Uplift AI faculty presentation][faculty].

| Slides | Requirement | Status | Evidence and precise limitation |
|---|---|---|---|
| 5, 7–8, 28 | Written problem canvas and root SRD | **Implemented as documents** | [Canvas][canvas], [SRD][srd]. Faculty signatures and validated niche are not established. |
| 5–7, 24–25, 28 | Signed/validated problem and real discovery | **Missing evidence** | Discovery plan exists; no completed 15-interview evidence or signed faculty acceptance found. |
| 9–10, 28 | Architecture, ERD, sequence, wireframes, typed contracts | **Implemented as design/code artifacts** | [Architecture][architecture], [wireframes][wireframes], [API docs][api-docs], Zod schemas. Some architecture drawings describe intended retrieval integration more broadly than the current case code; section 10 below shows the actual separation. |
| 7, 17 | Core actions and human approval gates | **Implemented for the synthetic workflow** | Case/task/proposal/decision actions exist; version/hash checks and read-only MCP constrain effects. Missing policy evidence does not prevent manual closure. |
| 10, 14–15, 17 | Tenant boundaries, modular code, secret separation, regression checks | **Implemented locally; hosted proof partial** | RLS migrations, role checks, server-only adapters, `.gitignore`, tests. These are concrete controls, not a certification of complete production security or zero PII exposure. |
| 2, 16–19, 28 | Three deployed agents: production RAG, voice, sales | **Partial** | Three feature modules exist, but voice lacks a conversational brain, RAG is optional and separate from case assessment, providers are disabled locally, and three deployed operational agents are not evidenced. |
| 11–13 | Structured output and prompt versioning | **Partial** | Zod schemas and separate prompts exist. The required three few-shot examples and HIGH/LOW grounding tags are absent. Sales prompt version constant exists but is not recorded in a sales run trace. |
| 13 | Semantic chunks around 500 tokens, 15% overlap | **Partial** | Ingestion splits reviewed text into 375-word windows with step 319, an approximate token/overlap policy. It is not a tokenizer-based or semantic boundary splitter. |
| 13 | Clean PDF parsing, tables/headers | **Partial / parser missing** | Watcher downloads PDF bytes; ingestion accepts a human-prepared reviewed JSON manifest. No PDF parser/OCR/Markdown table extraction is implemented. |
| 13 | Hybrid vector plus BM25 retrieval | **Partial** | Pinecone plus PostgreSQL `plainto_tsquery`/`ts_rank` and reciprocal rank fusion. PostgreSQL ranking here is not BM25. External execution is unverified/inactive locally. |
| 12–13 | Source citations and grounded answers | **Partial** | Clause/revision/URL/effective-date references exist; hybrid path validates IDs. Case references are static. Page-number citation metadata and case-time selection of applicable policy versions are not implemented. No current corpus state was queried. |
| 7 | More than 90% grounded accuracy and injection evaluation | **Partial; benchmark missing** | Injection/reference-validation tests exist, but the 50-case evaluator only checks deterministic decision labels and says human review PENDING. It never measures RAG grounding. |
| 16, 18 | Streaming voice, interruption handling, Vapi/LLM/ElevenLabs, logged transcript, <2 s | **Partial; several elements missing** | Groq upload transcription and browser TTS exist. Streaming conversational pipeline, Vapi, ElevenLabs, persisted transcript, and demonstrated end-to-end latency target are absent. |
| 16–17 | MCP tools and execution safety | **Implemented limited interface** | Read-only stateless JSON-RPC tool server with three tools. Not a generic agent tool loop or proof that an external MCP client was connected. |
| 19 | Sales CRM enrichment and personalized follow-ups | **Partial** | Threshold qualification, optional next-step selection, template draft, saved follow-up. No external CRM enrichment, calendar, or email. |
| 19 | Deep-research agent across PDFs, SQL, and live web | **Missing as a dedicated agent** | Policy lookup and watcher exist; no separate research agent synthesizes all these sources. |
| 2, 20–21 | n8n trigger → ingestion/context → action/reporter | **Partial** | Three workflow JSON exports and endpoints exist. Exports are inactive with placeholder credentials. Recovery webhook wakes existing jobs; it does not ingest upstream flight payloads. No n8n summarizer/dynamic-memory node or full HTML scraper is present. |
| 21 | Durable state, retries, error workflow, JSON backups | **Partial overall** | Jobs, leases, exponential job rescheduling, and workflow backups exist. n8n HTTP retry waits are fixed at 2 seconds, not exponential. Gemini calls disable their own automatic retries. Error alerts are local records, not Slack/email delivery. |
| 2, 9, 22–23, 28 | Next.js + Supabase on Vercel, CI/CD, previews/custom domain | **Partial** | Next.js, Supabase adapters, build/test CI file and runbooks exist. Local configuration uses PGlite; no remote Git, commits, Vercel metadata, or deployment URL was found here. The user’s successful launch is acknowledged; an external deployment has not been inspected. |
| 22 | Streaming AI UX, embedded chat, smart alerts | **Partial / elements missing** | Clear states and citations exist; responses use complete JSON. No streaming chat or active push/email notification system. The bell is an approvals link. |
| 23 | Per-user token/cost/latency telemetry | **Partial** | Workspace runs record selected successful latencies; policy selection records available model tokens. No complete per-user cost ledger, sales run telemetry, model-failure coverage, or comprehensive tool tracing. |
| 23–25 | Landing analytics and customer-tested waitlist | **Partial** | Landing form and VIEW/INTEREST events exist. No proof of real customer testing, activation/retention/thumbs-up metrics, or analytics UI. |
| 24–26 | 15 interviews, 3 pilots, pricing tiers, unit economics, >75% margin | **Missing evidence / planned** | [Discovery plan][discovery] and pricing hypothesis exist. No validated commercial tiers, measured margins, or real traction evidence found. |
| 14–15, 27 | GitHub branches, commits, PR review, portfolio | **Partial** | Local Git initialized, source present, GitHub Actions YAML present. No commits or remotes in the inspected repository, so remote history/reviews/running CI are not established. |
| 27–29 | Two-minute recording, case study, final eight-slide pitch, 90-day plan | **Partial documents; final evidence missing** | Demo/pitch outline exists; no actual demo video or TripRescue final pitch deck found. The supplied faculty PPT is the assignment reference, not the student pitch. |

Slide 8’s dollar/latency figures are part of an SRD example, not proof that this application achieves them. Slide 7 explicitly lists grounding and voice target metrics. An application that runs successfully can still have these course gates open.

Sources: [faculty deck][faculty], [prompt source][prompts], [policy ingestion][ingestion-script], [retrieval code][policy-search], [workflow exports][workflow-recovery], [CI][ci], [evaluation script][evaluation-script], [prior validation record][validation].

## 7. Automatic triggers versus manual intervention

### 7.1 What happens automatically after a user action

| Initial event | Automatic consequences in existing code |
|---|---|
| First eligible local database initialization | Apply missing migrations and seed fixtures/memberships. This is why an audit should not casually open the local database. |
| Browser opens a dashboard | Config/session snapshot requests. No airline monitoring starts. |
| Browser opens `/welcome` | Attempt to record a page view. |
| Operator clicks synthetic cancellation | `simulate()` sends an event, asks the worker to process one job, and reloads data. |
| Accepted disruption event | Database transaction records observation, updates trip/case, creates job/audit. |
| Human approves proposal | Save decision and create/reset a 24-hour follow-up. No future timer or message is sent by this function. |
| Human creates onboarding lead | Save qualification/draft with pending follow-up deadline. |
| Human sends synthetic recording | Transcribe through Groq only if consent/configuration checks pass. |

This is **triggered automation**: software carries out several steps after a known trigger. It is not a continuously running flight-watching agent.

### 7.2 n8n schedules that are defined but not proven running

All three exported workflows have `active:false` and `CONFIGURE_IN_N8N` credential placeholders. That is the state of the repository exports, not conclusive proof about any separately imported n8n instance.

| Export | Trigger and actual work |
|---|---|
| `recovery.workflow.json` | Every-minute schedule or authenticated `triprescue-event` webhook → `POST worker/run` → `POST worker/report`. Worker processes at most one ready job per workspace for the first ten eligible workspaces in each call. No flight status fetch occurs. The webhook body is not forwarded into `ingest()`. |
| `maintenance.workflow.json` | Every 24 hours → `worker/policies/check` → `worker/maintenance` → `worker/report`. Downloads/hashes fixed policy URLs, marks overdue follow-ups, deletes old content, and reports counts. If the first node fails after retries, the later maintenance node is not guaranteed to run. |
| `errors.workflow.json` | n8n Error Trigger → `worker/error`. Stores a generic workflow alert and logs a generic server error. No Slack/email notification. Other workflows still need the error workflow assigned in n8n settings. |

`npm run worker` is a **one-shot** command that calls `worker/run`. It is not a daemon. Likewise, lease expiry and retry times only make a job eligible: another worker call is needed to reclaim/run it. Failed work stops after three attempts unless an admin replays it.

The ordinary app does not call n8n when you click Simulate; it directly calls its own queue API. There is no Vercel cron configuration or browser interval driving the queue. Merely having a worker secret does not start a scheduler.

### 7.3 Actions still requiring a human or an external scheduler

Flight-provider checks, case facts/evidence, proposals, approval/rejection, simulated responses, closure/reopening, lead follow-up review, failed-job replay, policy PDF review/manifest preparation/activation, credentials, n8n import/activation, deployment, backup/restore, and real pilot work remain manual or setup-dependent.

Thirty-day retention only occurs when `maintain()` is actually invoked. It deletes old trips and dependent records based on trip creation age, even if a case is still open; it is not a “30 days after closure” rule. Audit/run/lead/contact/event cleanup has its own time filters. Backups/artifact files are not rotated by this function. `OVERDUE` is a saved task state, not proof anyone has been notified.

Evidence: [database bootstrap][database], [simulation client][workspace], [job runner][jobs], [worker script][worker-script], [maintenance/reporting][maintenance], [three exports][workflow-recovery], [worker handlers][api].

## 8. External APIs and current activation status

The following status is based on the inspected local configuration, not on an unqueried remote deployment.

| Integration | Purpose and actual function | Current checked local state |
|---|---|---|
| Supabase Auth | Hosted password login and `getUser()` identity verification in `supabase()`/`currentActor()` | Credentials absent; local signed demo identities are used under the inspected flags. |
| Supabase/Postgres database | Hosted storage through `createPostgresDatabase()` and server-only `pg` connection; migrations provide RLS | `DATABASE_URL` absent. Existing local PGlite directory present; contents not opened. |
| Gemini text model | Constrained citation-ID or sales-next-step selection via LangChain | Disabled by free-provider flag and missing key. Default model name in code is `gemini-3.1-flash-lite`, overridable by environment. |
| Gemini embedding model | `embedQuery()` during hybrid search, `embedDocuments()` during activation | Disabled locally. Default code name is `gemini-embedding-001`. Embeddings convert text into numeric vectors; they do not produce a legal decision. |
| Pinecone | Store/search policy vectors under `workspace-<id>` namespaces | Missing key/index and provider flag off. No vector query currently enabled by the inspected configuration. |
| Groq | Whisper `whisper-large-v3-turbo` transcription in `transcribe()` | Missing key/flag off; recording upload cannot complete provider transcription locally as configured. |
| Aviationstack | HTTPS flight-status request in `aviationStatus()` for `LIVE` trips | Missing key/flag off. Coverage and freshness unverified. Cached normalized observations last five minutes. |
| Amadeus test API | OAuth token and development flight-offer search in `amadeusSearch()` | Missing ID/secret/flag off. The endpoint returns `TEST_DATA`; no production booking integration exists. |
| Official DGCA URLs | Fixed PDF downloads in `watchPolicies()`; draft source registration | No API key or free-provider flag required. Calls only occur when explicitly invoked by script/worker; not called by the ordinary cancellation demo. No request was made in this audit. |
| Browser speech synthesis | Speak a template count summary | Independent of external keys; supported-browser/device dependent. Not an ElevenLabs service. |
| n8n | External workflow runtime invokes protected worker endpoints | Exports exist inactive with placeholders. Worker secret present locally, but runtime/import/activation unverified. n8n is not a dependency started by `npm run dev`. |
| Vercel | Optional application hosting and deployment | No `.vercel` metadata or remote deployment evidence in this checkout. Local launch does not establish a Vercel deployment. |
| GitHub Actions | CI on push/PR when hosted on GitHub | YAML exists. No Git remote/commit history found here, so a running remote pipeline is not evidenced. |

The Amadeus route `POST providers/search` exists, but no dashboard button calls it. Its returned options are not saved to `recovery_options` by that handler and are not consumed by the cancellation evaluator. Thus adding credentials alone will not replace the three synthetic case alternatives with Amadeus results. Supported test time-zone normalization uses a fixed set of Indian airport codes and IST; unknown airports require review.

`providerEnabled()` only checks the operator-set confirmation flag and a named value. It does not verify a service plan, subscription cost, coverage, or credential validity. The app implements request-count reservations: Aviationstack 80/month, Amadeus 40 searches/month, Gemini 100 reservations/day, Pinecone queries 100/day, Groq transcription 20/day, and official-policy fetch 2 watcher invocations/day (each invocation fetches both PDFs). These are application limits, not verified live provider quotas or a monetary cost guarantee. A hybrid search normally reserves Gemini once for embedding and once for selection. Cache hits can avoid some calls.

No payment, ticketing, airline email, AirSewa complaint submission, Slack, Vapi, ElevenLabs, OpenAI API, or external CRM/calendar adapter was found.

Evidence: [providerEnabled()][config], [provider calls][providers], [agents][policy-search], [policy fetcher][watcher], [budgets/cache][budgets], [ingestion/indexing script][ingestion-script], [API provider dispatch][api].

## 9. Why can a resolved case still show missing policy evidence?

**Because workflow completion and policy certainty are stored separately, and the closure function does not require the assessment to be complete.**

| Stored field | Meaning |
|---|---|
| `recovery_cases.status` | Where the operator has put the case in the handling workflow, such as `FOLLOW_UP` or `RESOLVED`. |
| `recovery_cases.facts` | The recorded notification time, cause, and booking channel. |
| `recovery_cases.assessment` | The last saved rule assessment, including `decision`, `missing`, explanation, and citations. |
| `trips.status` | Last recorded flight status, which can remain `CANCELLED` after manual case closure. |

`transition(..., 'RESOLVE', reason)` updates the workflow status/version/time, marks follow-ups done, supersedes pending proposals, and appends the reason to the audit log. It does **not** call `evaluate()`, fill in missing facts, clear the `missing` array, verify an airline outcome, or check that a proposal was approved. Closure is available from any non-resolved case, provided the user has write access and the API receives a sufficiently long reason.

`CaseDetail()` renders `c.assessment.missing` whenever it has entries, regardless of `c.status`. That is why the green resolved workflow badge and missing-information panel can coexist. Reopening is required before editing facts on a resolved case; both the UI and `evaluate()` enforce that restriction.

The implementation preserves the assessment rather than erasing uncertainty on closure. The browser scenario explicitly checks that information is missing and then closes the case without filling it in. This coexistence is therefore expected in the current demonstration path, not merely a stale browser badge. That is evidence of current behavior, not proof that a future production policy should permit closure with outstanding evidence.

However, **the code does not enforce an “evidence complete” release rule at closure**. Do not present `RESOLVED` as a verified refund, compensation decision, rebooking, or proof that all questions were answered. It means an operator recorded closure. A future stricter product might distinguish “closed manually / evidence outstanding” from verified recovery or require a closure checklist. That is a possible product change, not functionality this audit added.

A saved assessment also does not recompute itself merely because time passes or you press Refresh. It can be an earlier assessment; rerunning evaluation is what checks freshness again. Policy references in case evaluation are static code references, while the separately activated RAG corpus is another system.

Evidence: [transition()][transition], [case rendering and disabled fields][case-ui], [evaluate()][evaluate], [browser scenario][e2e], [schema fields][schema-core].

## 10. Beginner walkthrough and actual communication diagram

### 10.1 A simple guided tour you can perform yourself

These steps describe how to use the already-running application. They were **not executed during this audit** and will change synthetic records if you perform them.

1. **Sign in as Administrator** in local demo mode. The app uses a synthetic identity; no Supabase account is created.
2. Open **Monitored trips**. Find TR101 BLR–DEL if it exists. If its old seeded dates are confusing, use Add trip to create a new future synthetic domestic trip with carrier country `IN`, no connection/codeshare, and clearly invented flight details. Avoid Reset unless you want its deletion behavior.
3. Click that trip’s **Simulate** button. Observe the case and missing facts. If evaluation is pending, use **Activity & runs → Run next job** until its evaluation runs; an older queued job may be processed first.
4. Read **Policy & evidence**. The references are code-defined starter references for this workflow. Use synthetic, non-future notification time and record channel/cause only as a demonstration. **Save & reassess** runs ordinary rules and invalidates older proposals; it does not call an airline or an LLM.
5. Read **Recovery alternatives**. Prices/schedules are invented. There is no booking button. If the stored alternatives expired, refreshing the page only filters them; reassessing an open simulated case regenerates the synthetic candidates.
6. Edit **Airline request draft** and choose **Create approval proposal**. Open **Approvals** and inspect version/hash/text. Choose **Approve draft**. This records permission only and creates follow-up; no message leaves the application.
7. Enter a synthetic note and choose **Simulate airline response**. Then enter a resolution note and choose **Mark resolved**. Check the timeline and JSON report. Understand the separate assessment state described in section 9.
8. Open **Policy library** and choose **Find references**. With the checked local configuration, expect no Gemini call. Starter references can appear when no activated matching corpus is found.
9. Open **Voice assistant**. **Read case summary** uses browser speech. Recording transcription will report a configuration error until Groq/free-provider settings are enabled; a transcript by itself never executes an instruction.
10. Open **Agency onboarding**. Enter a synthetic agency example with 30 monthly trips. Expect `PILOT_CANDIDATE`, a template draft, and a follow-up deadline. Nothing is sent. This form does not retrieve people who joined through `/welcome`.
11. Open **Activity & runs**. `POLICY_RULES` rows are rules, not LLM runs. Use Settings to inspect configuration booleans, not to connect accounts. The bell simply opens approvals.
12. Optionally inspect `/welcome`. Submitting the interest form stores contact details and consent in the database; it does not send an email. Do not mistake test submissions for actual customer demand.

### 10.2 Architecture diagram based on the code

Solid arrows show core local communication. Dashed arrows show optional, separately triggered external paths. There is intentionally no arrow from case evaluation to the RAG search: that call does not exist.

```mermaid
flowchart TD
  User["Agency operator in browser"] --> UI["React Workspace pages"]
  UI --> API["Next.js /api/v1 handler"]
  API --> Auth["currentActor + membership + input validation"]
  Auth --> Engine["Case engine: ingest / runOneJob / propose / decide / transition"]
  Engine --> Rules["assess + syntheticOptions + rankOptions"]
  Engine --> DB["Postgres records: trips, observations, jobs, cases, options, approvals, followups, audit"]
  API --> Snapshot["snapshot: read saved state and rerank stored offers"]
  Snapshot --> DB
  Snapshot --> UI

  DB --- Local["Current local mode: persistent PGlite"]
  DB -. "hosted configuration" .- Cloud["Supabase Postgres via pg"]
  Auth -. "hosted identity" .-> Supabase["Supabase Auth getUser"]

  UI -. "Policy library request" .-> RAG["policySearch: separate reference lookup"]
  RAG --> Clauses["Postgres active policy clauses"]
  RAG -. "optional embedding + constrained selection" .-> Gemini["Gemini via LangChain"]
  RAG -. "optional vector search" .-> Pinecone["Pinecone workspace namespace"]

  UI -. "manual LIVE status check" .-> Aviation["aviationStatus / Aviationstack"]
  Aviation -. "normalized observation" .-> Engine
  Dev["Authenticated API caller, no search button in UI"] -.-> Amadeus["amadeusSearch / Amadeus test offers"]
  Amadeus -. "test results only, not case ingestion" .-> Dev

  UI -. "consented audio upload" .-> STT["transcribe / Groq Whisper"]
  UI --> TTS["Browser speech synthesis of fixed summary"]
  UI --> Sales["qualifyLead: threshold + template"]
  Sales --> DB
  Sales -. "optional next-step selection" .-> Gemini

  N8N["n8n schedules/webhook, if imported and activated"] -.-> Worker["Protected worker endpoints"]
  Worker --> Engine
  Worker --> Maintenance["maintain / operationalReport"]
  Maintenance --> DB
  Worker -. "policy watch" .-> DGCA["Fetch fixed DGCA PDFs and register DRAFT versions"]

  Client["Authenticated external MCP client"] -.-> MCP["/api/mcp: read-only tools"]
  MCP --> Snapshot
  MCP --> RAG
```

### 10.3 Read the cancellation sequence as messages between components

```mermaid
sequenceDiagram
  participant U as Operator
  participant UI as Workspace UI
  participant API as Next.js handler
  participant E as Case engine
  participant D as Postgres
  U->>UI: Click Simulate
  UI->>API: POST observations
  API->>E: ingest(synthetic event)
  E->>D: Observation + trip update + case + job + audit, one transaction
  UI->>API: POST jobs/run
  API->>E: runOneJob()
  E->>D: Claim ready job and lease
  E->>E: assess() + syntheticOptions() + rankOptions()
  E->>D: Save assessment, options, run measurement, mark job DONE
  UI->>API: GET snapshot
  API->>D: Read case and related records
  U->>UI: Create draft proposal
  UI->>API: POST proposals
  API->>E: propose()
  E->>D: Save version + hash, set AWAITING_APPROVAL
  U->>UI: Approve exact draft
  UI->>API: POST approvals
  API->>E: decide()
  E->>D: Approval record + FOLLOW_UP + deadline + NO_EXTERNAL_ACTION
  U->>UI: Simulate response, then record closure note
  UI->>API: POST cases/transition for each action
  API->>E: transition()
  E->>D: Complete followups, record RESOLVED, preserve assessment
  Note over U,D: No airline dispatch, booking, refund, or Gemini call in this sequence
```

## Appendix A. Where to look when learning the code

| Location | Why it exists |
|---|---|
| `src/app/page.tsx`, `[section]/page.tsx`, `welcome/page.tsx` | Next.js page entry points. Main business screens render the shared workspace component. |
| `src/components/workspace.tsx` | Dashboard state, page sections, forms, request helpers, and user button handlers. |
| `src/components/landing.tsx` | Public explanation and consented-interest form. |
| `src/app/globals.css`, `layout.tsx`, error/not-found pages | Appearance, responsive behavior, document layout, and fallback screens. |
| `src/app/api/v1/[...path]/route.ts` | Central REST request dispatcher. Some operations are inline rather than named service functions. |
| `src/app/api/mcp/route.ts` | Small, stateless read-only MCP tool interface. |
| `src/server/engine.ts` | Transactional workflow, evidence, proposals, decisions, and case state changes. |
| `src/domain/policy.ts` | Static citations, conservative rule assessment, synthetic candidates, ranking, unused-in-UI look-in checker. |
| `src/server/agents.ts`, `src/agents/prompts.ts`, `src/domain/retrieval.ts` | Optional constrained AI calls and reference selection, not the core cancellation workflow. |
| `src/server/providers.ts` | Flight status/search and HTTP provider error boundary. |
| `src/server/auth.ts`, `db.ts` | Identity verification and transaction/database implementation. |
| `src/server/budgets.ts`, `http.ts` | Database-backed request reservations/rate limits/cache; bounded request-body parsing. |
| `src/server/policy-sources.ts`, `scripts/policy-fetch.ts`, `policy-ingest.ts` | Fetch/hash official PDFs; accept reviewed text; index and activate sources after manual review. |
| `src/server/maintenance.ts`, `backup.ts`, scripts | Retention/overdue marking, operational counts, portable backup and empty-database restore. |
| `supabase/migrations/001_core.sql` | Core tables, workspace/role checks, RLS, active-clause visibility, indexes and uniqueness. |
| `002_policy_integrity.sql` | Policy review metadata/activation check, nullable token measurements, workflow alerts. |
| `003_landing.sql` | Private consented-interest records and anonymous view/interest events. |
| `004_recovery_options.sql` | Saved option data and lead follow-up deadline/status. |
| `automation/*.workflow.json` | n8n definitions to import and configure; not an embedded scheduler. |
| `tests/`, `e2e/` | Regression test source. Integration tests use embedded Postgres; browser tests simulate user mutations. |
| `evaluation/cases.json`, `scripts/evaluate.ts` | Fifty fixed deterministic condition cases. Evaluation’s `question` is descriptive text; the script supplies structured facts directly to `assess()`. It does not send the question through an LLM. |
| `.github/workflows/ci.yml`, package/config files | Build/test tooling and a future GitHub-triggered verification pipeline. CI definition does not publish to Vercel. |
| Root SRD/canvas/architecture/roadmap and `docs/` | Specifications, operating instructions, and planned/reported evidence. Source code takes precedence over a broader claim in a planning document. |
| Original context and faculty PPTX | Product handoff and course requirements, not proof of completion. |

## Appendix B. What the existing tests prove, and what they do not

[The historical validation file][validation] records 66 unit/integration tests, seven production-build browser tests, and 50/50 offline condition cases from 15 November 2026. This audit inspected their source and that record but did not rerun them. A historic dependency-audit result is also a historic snapshot, not a current security guarantee.

Concrete regression coverage includes duplicate/late/conflicting observations, event-key conflicts, wrong payload hashes, concurrent decisions, replaced drafts, cross-workspace restrictions, viewer restrictions, revoked membership, failed/reclaimed leases, quotas, provider error handling, test-offer normalization, policy reference validation, maintenance, and portable backup restoration. Browser tests cover the synthetic recovery journey, MCP tool restrictions, landing consent, viewer restrictions, origin rejection, a no-corpus injection prompt, and mobile containment.

These tests do not establish live airline coverage, a human-reviewed legal corpus, real LLM prompt-injection robustness across an activated corpus, production cloud security, measured end-to-end voice latency, actual n8n execution, customer demand, or passenger recovery outcomes. In particular, a no-corpus test returning safe starter references does not exercise a configured Gemini agent against a malicious retrieved document.

## Source references

The links below point to files and verified function locations in this checkout. They allow you to move from an explanation to its implementation. No secret values are included.

[config]: <src/lib/config.ts>
[database]: <src/server/db.ts:113>
[validation]: <docs/VALIDATION.md>
[types]: <src/lib/types.ts>
[seed]: <src/server/seed.ts:3>
[membership]: <src/server/engine.ts:74>
[canvas]: <BUSINESS_PROBLEM_CANVAS.md>
[pages]: <src/app/[section]/page.tsx>
[workspace]: <src/components/workspace.tsx:157>
[api]: <src/app/api/v1/[...path]/route.ts:48>
[auth]: <src/server/auth.ts:54>
[snapshot]: <src/server/engine.ts:486>
[overview]: <src/components/workspace.tsx:442>
[create-trip]: <src/server/engine.ts:82>
[trips-ui]: <src/components/workspace.tsx:624>
[providers]: <src/server/providers.ts>
[trip-table]: <src/components/workspace.tsx:992>
[case-ui]: <src/components/workspace.tsx:1112>
[evaluate]: <src/server/engine.ts:240>
[propose]: <src/server/engine.ts:336>
[decide]: <src/server/engine.ts:379>
[transition]: <src/server/engine.ts:439>
[css]: <src/app/globals.css>
[proposal-ui]: <src/components/workspace.tsx:1415>
[schema-core]: <supabase/migrations/001_core.sql>
[policy-ui]: <src/components/workspace.tsx:1488>
[policy-search]: <src/server/agents.ts:19>
[policy]: <src/domain/policy.ts>
[voice-ui]: <src/components/workspace.tsx:1559>
[transcribe]: <src/server/agents.ts:205>
[sales-ui]: <src/components/workspace.tsx:1694>
[qualify-lead]: <src/server/agents.ts:154>
[schema-options]: <supabase/migrations/004_recovery_options.sql>
[activity-ui]: <src/components/workspace.tsx:758>
[jobs]: <src/server/engine.ts:292>
[settings-ui]: <src/components/workspace.tsx:1816>
[landing]: <src/components/landing.tsx>
[schema-landing]: <supabase/migrations/003_landing.sql>
[ingest]: <src/server/engine.ts:112>
[e2e]: <e2e/recovery.spec.ts>
[retrieval]: <src/domain/retrieval.ts>
[prompts]: <src/agents/prompts.ts>
[maintenance]: <src/server/maintenance.ts>
[watcher]: <src/server/policy-sources.ts:22>
[mcp]: <src/app/api/mcp/route.ts>
[policy-tests]: <tests/policy.test.ts>
[faculty]: <Uplift AI - Student Project Execution & Product Escalation Blueprint.pptx>
[srd]: <SRD.md>
[architecture]: <ARCHITECTURE.md>
[wireframes]: <docs/WIREFRAMES.md>
[api-docs]: <docs/API.md>
[ingestion-script]: <scripts/policy-ingest.ts>
[workflow-recovery]: <automation/recovery.workflow.json>
[ci]: <.github/workflows/ci.yml>
[evaluation-script]: <scripts/evaluate.ts>
[discovery]: <DISCOVERY_PLAN.md>
[worker-script]: <scripts/worker.ts>
[budgets]: <src/server/budgets.ts>

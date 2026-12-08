# Faculty requirement traceability

Authority: supplied 30-slide Uplift AI blueprint, extracted during planning. A local implementation is not a deployed agent or completed venture validation.

| Slides | Requirement                                                               | Repository evidence / open gate                                                                                 |
| ------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 2–4    | 3 deployed agents, n8n, full-stack MVP, venture; four roles               | RAG/voice/sales modules and workflow exports; remote deployment and assigned real team roles pending            |
| 5–8    | Signed canvas and SRD; stories, triggers, privacy, latency/cost/grounding | Canvas, SRD, API, evaluation dataset; faculty signatures and benchmark evidence pending                         |
| 9–10   | Next.js, Supabase, Pinecone, LangChain; diagrams, contracts, isolation    | ARCHITECTURE.md, docs/API.md, migrations and RLS tests; hosted verification pending                             |
| 12–13  | Structured outputs, versioned prompts, hybrid retrieval and citations     | src/agents/prompts.ts, agents/retrieval modules, reviewed ingestion; activated corpus pending                   |
| 14–15  | Modular code, secrets, Git workflow, tests and small slices               | Separate domain/server/UI, .env.example, CI; no remote repository fabricated                                    |
| 16–19  | MCP safety, voice, sales workflow                                         | Authenticated read-only MCP, consent/transcription, draft-only qualification; credentialed measurements pending |
| 20–21  | Ingestion, summarization/context, reporting, retries, error workflow      | n8n exports, typed compact inputs, worker/outbox, official source watcher; actual n8n import/execution pending  |
| 22–23  | Deployed UI, Auth/RLS, rate caps, CI, telemetry and analytics             | Application, build/tests, agent_runs, landing_events; Vercel URL and cloud smoke evidence pending               |
| 24–26  | 15 interviews, 3 pilots, landing/pricing, >75% gross margin               | Discovery plan, public landing and honest pricing hypothesis; all real validation and measured margin pending   |
| 27–29  | GitHub portfolio, two-minute demo, 8-slide pitch, 90-day roadmap          | README, DEMO_AND_PITCH.md; real recording, repo URL and traction pending                                        |

The slide 7 <2-second voice target remains a target; no measured claim is made. The slide 8 $0.04/<5-second examples are template figures, not achieved metrics. No human interviews, signatures, endorsements, signups, or pilot outcomes are generated.

## Passenger-first Stage 0/1 checklist — 16 November 2026

Current authorization stops at structured travel intake. Conversation messages use local rules, not an LLM. Booking, flight search and new monitoring integrations remain disabled. The earlier agency modules are preserved, not counted as newly deployed passenger agents. See STAGE_0_1.md for the implemented slice and validation evidence.

| PPT slides | Checkpoint                                                                                          | Current status                                                                   | Next evidence / stage                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1          | Course identity and project context                                                                 | Supplied source retained                                                         | Keep source separate from student deliverables                                                |
| 2          | Three deployed agents: RAG, voice, sales                                                            | Partial legacy modules; no new deployed agents                                   | Stage 4 RAG; Stage 5 voice/sales and hosted evidence                                          |
| 2, 20–21   | Hybrid n8n scraper/context/reporter                                                                 | Inactive exports; official PDF hash watcher                                      | Stage 5 activation, parsing/context, reports and errors                                       |
| 3          | Four named team responsibilities                                                                    | Not assigned/verified                                                            | Document actual people and combined responsibilities                                          |
| 4          | Seven-stage lifecycle                                                                               | Milestone plan exists; current authorization only Stage 0/1                      | Review each stage before expansion                                                            |
| 5–6        | Signed canvas and validated niche                                                                   | B2C direction confirmed by user; signatures/research missing                     | Faculty acceptance of narrow traveler workflow; genuine interviews                            |
| 7–8        | SRD, stories, triggers, approvals, cost/latency targets                                             | Stage 1 scope and contract documented; no booking approval service yet           | Stage 2 immutable booking approval; later measured targets                                    |
| 7          | Zero PII exposure                                                                                   | Synthetic-only local intake; no external model processing                        | Privacy review before real data/LLM/voice; no compliance certification claimed                |
| 7, 23      | >90% grounded accuracy and <2s voice                                                                | Not measured; local parser tests are not RAG/voice evaluations                   | Human-reviewed ≥50-case model evaluation and latency distribution                             |
| 9–10       | Diagrams, typed APIs, Postgres, Auth/RLS, vectors                                                   | Local ownership and typed API tested; hosted/vector gates remain                 | Update diagrams with later services; Supabase/namespace verification                          |
| 11–12      | Model prompts, three few-shot examples, structured output, HIGH/LOW grounding, versions             | Legacy selector prompts partial; passenger uses no model                         | Stage 4/5 model prompts and evaluation; never label parser as AI inference                    |
| 13         | Clean PDF parsing, semantic chunks, ~500 tokens/15% overlap, BM25+vectors, citations                | Legacy manual ingestion/word chunks and ts_rank; not exact full requirement      | Stage 4 reviewed parsing, lexical/vector ranking, citation entailment                         |
| 14–15      | Rules, modular code, secrets, small tested slices, Git/peer reviews                                 | Local baseline checkpoint; typed modules/tests; no remote/peer review evidence   | Meaningful commits/PR review; preserve baseline and user data                                 |
| 16–17      | MCP, least privilege, injection safety, human approval                                              | Legacy read-only tools; passenger cookie denied agency/MCP access                | Passenger-scoped MCP in Stage 5; no booking/approval write tools                              |
| 18         | Streaming voice, interruption, Vapi/LLM/TTS, transcript                                             | Legacy STT/browser summary only; not full requirement                            | Stage 5; faculty review of provider substitutions and consented transcript policy             |
| 19         | Sales/CRM enrichment and multi-source research                                                      | Legacy draft qualification; no full CRM/research agent                           | Internal acquisition module and evidence-backed research; keep out of passenger navigation    |
| 20–21      | Stateful automation, exponential model retries, Slack/email errors, JSON backups                    | Existing durable queue/retry; no activated n8n or external alerts                | Stage 3 scheduler; Stage 5 operational/error evidence; messaging still requires authorization |
| 22–23      | Streaming UX, alerts, Supabase, Vercel/custom domain, previews, quotas                              | Local passenger UX/state; no streaming model, hosted validation or custom domain | Stage 5 deployment/preview/auth tests; genuine telemetry                                      |
| 23         | Per-user tokens/cost, activation, retention, feedback                                               | Not implemented for new passenger model calls (none exist)                       | Stage 5 measurement; distinguish zero calls from unknown future costs                         |
| 24–25      | 15 interviews, waitlist, 3+ pilots                                                                  | No completed research claimed                                                    | Genuine traveler evidence; faculty B2C acceptance                                             |
| 26         | Three pricing tiers, >75% margin, ROI                                                               | Hypotheses only                                                                  | Measure search/booking/AI/support costs; no paid services authorized                          |
| 27–29      | Production GitHub, live URL, two-minute demo, case study, readiness, eight-slide pitch, 90-day plan | Local documentation/checkpoint only                                              | Real artifacts and validation; no fabricated deployment or traction                           |
| 30         | Blank slide                                                                                         | No extracted requirement                                                         | None                                                                                          |

Slide 6 favors B2B/SMB workflows and discourages broad consumer wrappers. The traveler-first direction is a user decision; faculty acceptance remains unverified. An intent parser or booking service does not substitute for the expressly named RAG, voice and sales agents.

## Stage 2 update — 17 November 2026 (supersedes Stage 1 current-status statements above)

| Faculty area | Stage 2 evidence | Remaining gate |
| --- | --- | --- |
| Slides 2–4: deployed RAG, Voice, Sales agents | Planning component added (`openrouter.ts`, `booking.ts`); earlier recovery/voice/sales preserved | Planning is not a substitute for these three deployed agents; no new deployment claimed |
| Slides 7, 11–12: model reasoning, structured tools, prompt examples | OpenRouter strict tool arguments, three intent examples, Zod, one-tool limit, deterministic validation and labeled fallback | Real inference unavailable without credentials; formal versioned prompt/grounding evaluation still partial |
| Slides 9–10, 14–17: architecture, data, permissions and approval | STAGE_2.md diagram, additive migration 007, RLS, immutable payload approval, durable attempt, no LLM booking tool | Hosted security/provider smoke testing and external peer review |
| Slides 20–21: durable automation | Booking uncertainty persisted; manual read-only reconciliation prevents automatic order retry | No passenger scheduler/n8n activation or error messaging; Stage 3 not started |
| Slides 22–23: UI and observability | Conversation, test-offer/approval UI, saved-turn model/token/tool/latency metadata, shared quotas and regression suites | No streaming inference, measured SLA, deployed pilot analytics or production readiness claim |
| Slides 13, 18–19: RAG, Voice, Sales | Earlier modules unchanged | Reviewed policy ingestion/grounding, streaming/interruption voice benchmark, full CRM research remain incomplete |
| Slides 5–8, 24–29: venture/discovery/submission | Updated passenger scope and documented tests | Genuine signatures, interviews, pilots, faculty B2C acceptance, margins, live URL, video and pitch remain required |

Credential state: OpenRouter and Duffel keys absent, providers disabled. Adapter tests use explicitly synthetic fixtures. No actual model inference or Duffel sandbox order was performed. Verified sandbox itinerary storage prepares only a future monitoring handoff; it does not activate monitoring. Detailed status and setup: [STAGE_2.md](STAGE_2.md).

## Stage 3 evidence update

Independent synthetic monitoring now uses durable jobs and an authenticated backend worker, with browser-free cancellation/recovery assessment and restart tests. `automation/synthetic-monitoring.workflow.json` supplies a ten-second n8n schedule; actual n8n import/publication/execution remains unverified because n8n is not installed. This is deterministic automation, not completion of the three deployed-agent requirement. RAG corpus/evaluation, streaming Voice/latency, Sales CRM/research/follow-up, deployment and human discovery gaps are listed in [STAGE_3.md](STAGE_3.md).

## Stage 4 checkpoint evidence — 18 November 2026

| Requirement | Evidence now available | Remaining gate |
| --- | --- | --- |
| n8n orchestration | Pinned Docker Compose, persistent encrypted-credential storage, loopback host-network configuration, inactive authenticated schedule export | Docker/n8n unavailable: actual import, publication and execution evidence not obtained |
| RAG agent | 3 hashed official snapshots, 97 page/clause chunks, local Postgres retrieval, bounded OpenRouter evidence selection, independently retryable job and persisted provenance | Human policy/OCR/amendment/applicability review; deployed agent evidence |
| Genuine inference | One disposable cancellation investigation: particle-ai/particle-1:free, 5009 tokens, 4 valid selected references | Full reviewed benchmark and production behavior not established |
| Grounding evaluation | 50 reviewable scenarios; 50/50 nonempty retrieval; 4/4 smoke citation IDs valid | 0 human-reviewed answers; factual accuracy/refusal quality unmeasured; >90% threshold unmet |
| Voice / Sales | Existing modules preserved | Streaming/interruption/latency; CRM/research/follow-up and deployment remain outstanding |

See [STAGE_4.md](STAGE_4.md) and `evaluation/REVIEW_PROCESS.md`. Simulated disruption, deterministic safety checks and actual model inference are labeled separately. No synthetic feedback or human review is invented.

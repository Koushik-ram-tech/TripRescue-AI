# Current scope amendment: passenger Stage 0/1

The user has authorized only provider feasibility/baseline work and passenger conversational intake. The individual traveler is now primary. Stage 1 provides isolated local synthetic identities, persistent structured intent, essential clarifications, local-date validation and explicit confirmation. It performs no LLM inference, provider search, booking, payment or airline messaging. Full scope and contracts are in `docs/STAGE_0_1.md`; the requirements below describe the retained legacy agency implementation, not the new primary navigation. Production/hosted passenger rollout and Stage 2 need separate review.

---

# TripRescue AI — System Requirements

Status: approved implementation direction; technical gates and real customer validation remain to be demonstrated.

## Users and scope

Primary: small Indian travel-agency operators. Administrators provision workspaces; operators manage recoveries; viewers evaluate read-only. The initial workflow handles a synthetic domestic Indian cancellation or delay. Complex connections, codeshares, international travel, uncertain causes, and stale evidence require human review. Actual booking, payment, refund submission, and airline dispatch are excluded.

## Functional requirements and acceptance

| ID   | Behavior                                                                       | Acceptance evidence                                            |
| ---- | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| FR01 | Invite-only hosted authentication; local-only demo personas                    | Hosted auth smoke test; browser viewer test                    |
| FR02 | Validate trip chronology, airports, environment, preferences                   | Zod boundary and ranking tests                                 |
| FR03 | Preserve evidence; deduplicate; reject future observations; retain late events | Workflow integration tests                                     |
| FR04 | One persistent case per trip, with explicit reopening/reconciliation           | Unique constraint and workflow tests                           |
| FR05 | Retrieve clause-level source references; no guessed entitlements               | Policy tests; human-reviewed grounding benchmark               |
| FR06 | Mark missing facts, unknown applicability, and unsupported itineraries         | Deterministic policy tests                                     |
| FR07 | Rank only feasible, clearly labeled alternatives                               | Price, expiry, route, timezone, chronology tests               |
| FR08 | Bind decisions to exact proposal version and payload hash                      | Concurrent decision and stale proposal tests                   |
| FR09 | Track follow-up, recorded responses, resolution, and reasons                   | Browser recovery test                                          |
| FR10 | Durable jobs with leases, retry limits, replay, and failure isolation          | Lease-recovery and exhaustion tests                            |
| FR11 | Central provider quotas, rate limits, explicit configuration errors            | Concurrent reservation tests                                   |
| FR12 | Consent-based voice; read-only summary; no spoken authorization                | Offline rejection tests; credentialed transcription smoke test |
| FR13 | Inbound lead qualification and draft-only outreach                             | Lead module and browser evaluation                             |
| FR14 | Public evaluation landing page, consented interests, minimal analytics         | Browser form test; no fabricated traction                      |
| FR15 | Read-only MCP case and policy tools                                            | MCP method/authorization browser API tests                     |

## Non-functional requirements

- Tenant checks apply in both the server and database. Membership is re-read; a cached UI role cannot grant access. Direct PostgREST requests lack the private server context and cannot mutate workflow tables.
- No secret in browser bundles, audit records, application errors, or commits. No raw audio retained by the application. Public policy text and synthetic case facts only go to AI providers. Consented landing contacts stay in the database and never enter RAG.
- Provider execution is disabled until FREE_PROVIDERS_CONFIRMED=1. Use only free, non-billing accounts. Quota exhaustion stops calls, preserving the case. No paid fallback.
- Individual HTTP provider calls time out after 10 seconds; worker API requests are bounded. Jobs have a 60-second lease, three attempts, and exponential retry scheduling. No worker failure marks a case resolved.
- The interface supports keyboard controls, mobile layouts, readable secondary text, and explicit loading/empty/error states. All displayed travel times are labeled IST; storage uses absolute timestamps.
- Application records and redacted logs expire after 30 days when maintenance runs. Backups require separate 30-day rotation. Free infrastructure is not an availability guarantee.
- Measure event receipt-to-case creation, workflow duration, AI tokens when reported, and transcription latency. Target voice response below two seconds; do not claim it before measurement. Unknown metrics remain unknown.

## Release gates

All critical integrity and authorization tests pass; a two-minute synthetic workflow succeeds; a fixed dataset of at least 50 human-reviewed questions exceeds 90% grounded/applicable responses with no invented entitlement/citation in critical cases; hosted Supabase RLS/auth smoke tests and restore rehearsal pass; free-tier quotas and vendor terms are verified. Interviews and pilots must be genuine.

The offline condition regression score is not the grounded RAG benchmark. Third-party service coverage, provider keys, source review, and deployment are explicit prerequisites for their respective gates.

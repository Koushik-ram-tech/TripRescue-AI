# Architecture

## System and trust boundaries

```mermaid
flowchart LR
  U[Invited operator] --> N[Next.js UI and typed API]
  N --> A[Supabase Auth getUser]
  N --> D[(Supabase Postgres and RLS)]
  F[Mock or licensed flight provider] --> N
  W[n8n scheduler or authenticated event] --> Q[Worker API]
  Q --> D
  D --> E[Deterministic case engine]
  E --> P[Versioned policy clauses]
  P --> R[Keyword and Pinecone retrieval]
  R --> L[LangChain constrained selector]
  L --> N
  E --> H[Proposal and human decision]
  H --> T[Follow-up and audit]
```

One Next.js application owns domain logic. n8n triggers work and reports outcomes; it does not own the case state machine. The Postgres jobs table is the transactional outbox: the observation, case, audit event, and pending evaluation are committed together. Local development uses embedded Postgres; hosted mode uses a server-only Postgres connection plus verified Supabase identity.

Each application transaction drops to `authenticated` and sets transaction-local actor and selected workspace context. RLS checks both that context and current membership. API keys and owner credentials are server-only. Public waitlist writes and provider counters are narrow owner-only server operations. Supabase REST clients cannot supply the private SQL context. Do not expose arbitrary SQL/RPC execution.

## Data relationships

```mermaid
erDiagram
  workspaces ||--o{ workspace_members : authorizes
  workspaces ||--o{ trips : owns
  trips ||--o{ observations : records
  trips ||--o| recovery_cases : opens
  trips ||--o{ jobs : enqueues
  recovery_cases ||--o{ proposals : prepares
  proposals ||--o| approvals : binds
  recovery_cases ||--o{ followups : tracks
  workspaces ||--o{ audit_logs : records
  workspaces ||--o{ agent_runs : measures
  policy_versions ||--o{ policy_sections : contains
```

A v1 trip is one segment; the connection/codeshare flags preserve complexity and force review rather than pretending to model complete multi-ticket journeys. Observations retain typed provider evidence. The workspace appears in composite parent/child foreign keys. Proposal hash, version, decision actor, and timestamp are immutable approval evidence. Audit and approval rows have no update/delete grant to the application role.

## Recovery sequence

```mermaid
sequenceDiagram
  participant O as Operator/feed
  participant API as API
  participant DB as Postgres
  participant W as Worker
  O->>API: Validated observation
  API->>DB: Lock trip; insert deduplicated evidence
  API->>DB: Update status; create case and job; append audit
  W->>DB: Claim ready job with lease token
  W->>DB: Evaluate facts; persist assessment and run
  O->>API: Create exact proposal payload
  API->>DB: Supersede older proposal; store new version and hash
  O->>API: Decide with version and hash
  API->>DB: Lock; record one decision; create follow-up
  Note over API,DB: No external execution exists in v1
```

State: OPEN → NEEDS_INFORMATION or UNDER_REVIEW → AWAITING_APPROVAL → FOLLOW_UP → RESOLVED. Rejection returns to review. New facts or contradictory evidence invalidate earlier proposals. A restored flight status requires reconciliation. A resolved case can be reopened with a reason; a newly observed disruption is an explicit audited reason for review.

## Interfaces and failure policy

Versioned `/api/v1` endpoints use Zod, no-store responses, same-origin mutation checks, current membership, and database rate limits. See `docs/API.md`. Provider adapters preserve mode/source/time and reject malformed data, unsupported time zones, missing coverage, stale inventory, timeouts, and quota exhaustion. A live case never receives a synthetic fallback.

Pinecone holds public policy chunks only, in workspace namespaces. Postgres remains authoritative for active source versions and citations; vector hits are revalidated against it. Reciprocal rank fusion merges keyword/vector matches. The LLM selects verified clause IDs; it cannot generate a new entitlement, citation, or write tool. Text displayed from the reviewed corpus is source text, not an unconstrained model answer.

Use a single local app process; never open the persistent PGlite directory simultaneously from a CLI and running server. Hosted workers use Postgres row locks and leases. Deploy migrations before app code that needs them. Roll back app code using the previous Vercel deployment; take a backup before schema changes and avoid destructive down migrations.

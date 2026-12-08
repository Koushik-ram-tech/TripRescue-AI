# API contracts

All operational routes are `/api/v1/*`, JSON, authenticated, workspace-scoped, no-store. Mutation requests require the exact APP_ORIGIN as Origin. Errors use `{error:{code,message}}`; database/provider internals are never returned. Standard errors include VALIDATION (400), UNAUTHENTICATED (401), FORBIDDEN (403), NOT_FOUND (404), STALE_PROPOSAL/INVALID_STATE (409), RATE_LIMIT/QUOTA_EXHAUSTED (429), and NOT_CONFIGURED (503).

| Method/path           | Input / response                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET config            | Public readiness booleans; no credentials                                                                                                                     |
| POST auth/login       | Local role, or hosted email/password; HTTP-only session                                                                                                       |
| POST auth/logout      | Clear/revoke session                                                                                                                                          |
| GET snapshot          | Actor, trips, cases, proposals, follow-ups, jobs, timeline, runs, leads                                                                                       |
| POST trips            | label, flightNumber, origin/destination, ISO offset departure/arrival, domestic, carrierCountry, codeshare, connection, mode, optional maxPrice/latestArrival |
| POST observations     | tripId, CANCELLED/DELAYED/SCHEDULED, optional externalId; synthetic source only                                                                               |
| POST cases/evaluate   | id, optional facts: noticeAt, cause, bookingChannel                                                                                                           |
| POST proposals        | caseId, exact message; returns id/version/payloadHash                                                                                                         |
| POST approvals        | id, version, payloadHash, APPROVED/REJECTED                                                                                                                   |
| POST cases/transition | id, RESOLVE/REOPEN/SIMULATE_RESPONSE, reason                                                                                                                  |
| GET cases/:id/report  | Case and timeline; educational disclosure                                                                                                                     |
| POST jobs/run         | Claim/process one queued job in the operator's workspace                                                                                                      |
| POST jobs/replay      | Failed job id; administrator only                                                                                                                             |
| POST providers/status | LIVE tripId; configured Aviationstack only                                                                                                                    |
| POST providers/search | tripId; Amadeus test offers only                                                                                                                              |
| POST policy/search    | Synthetic question, max 1000 characters                                                                                                                       |
| POST voice/transcribe | Multipart consent=yes and audio file <=5 MB                                                                                                                   |
| POST leads            | Synthetic company, volume, pain; draft-only output                                                                                                            |
| POST demo/reset       | Local admin only; synthetic trips and dependent records                                                                                                       |
| POST landing/interest | Public agency/email/consent=true; private consented record                                                                                                    |
| POST landing/view     | Public anonymous page-view event; no visitor identity                                                                                                         |

`worker/run`, `worker/report`, `worker/maintenance`, `worker/policies/check`, and `worker/error` are POST with an independent random >=32-character Bearer WORKER_SECRET. They never accept a caller-supplied workspace or SQL. Store this credential only in the app server and n8n. It is administrative and must not be supplied to a browser.

`/api/mcp` is a stateless JSON-RPC POST interface supporting initialize, ping, tools/list, and tools/call. Tools: list_cases, case_summary(caseId), search_policy(question). Authenticate with a verified Supabase user bearer token, or the same-origin signed local browser session. There is no approval, send, deletion, booking, or payment tool. GET streaming is intentionally unsupported.

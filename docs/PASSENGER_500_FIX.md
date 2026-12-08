# Passenger message HTTP 500: diagnosis and repair

## Observed failure

The supplied Bengaluru → Mumbai request returned HTTP 500 with `{"error":"Passenger service unavailable."}`. `src/components/passenger.tsx` sends the request from `send()` through `api()` to POST `/api/passenger/message`. `api()` throws the response's error string; the component displays it beside **Reload conversation**.

The API checks loopback/demo configuration and origin, resolves the cookie through `passengerActor()`, applies rate limiting, validates the message with Zod and invokes `changeConversation()`. That function locks the owned conversation, checks its version, parses the request, updates state and inserts an audit entry in the **same transaction**.

The route's catch block converts unexpected exceptions to the generic HTTP 500 response. Existing development logs contained no underlying exception because that catch block does not log it. The error text itself therefore did not identify which backend step failed.

## Confirmed cause

A filesystem copy of the existing local database was inspected in a temporary directory. The original database was never opened through a second PGlite process or modified during diagnosis.

The copy showed:

- `005_passenger_intake` already recorded in `schema_migrations`.
- Passenger tables and three conversation records present.
- Only `tenant_insert` and `tenant_read` policies on `audit_logs`; **`passenger_intake_audit` was absent**.

Calling the actual `changeConversation()` service with the exact example, an existing copied conversation's owner and its current version reproduced:

```
SQLSTATE 42501
new row violates row-level security policy for table "audit_logs"
insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,$4,$5)
```

The existing passenger membership is intentionally `viewer` in the legacy domain. The ordinary audit INSERT policy requires legacy write access, which viewers do not have. Migration 005's first version created passenger tables, but its narrowly scoped passenger audit policy was added later during implementation. This database had already applied the earlier version. Startup skips migrations whose filename version is already recorded; editing 005 did not update the existing database.

Session creation, conversation creation and parsing could succeed, but the audit insertion failed and rolled back the entire message update. The copied conversation's version remained unchanged after the exception. This is not an origin, expiry, parameter binding, parser or optimistic-version error.

## Minimal repair

- `supabase/migrations/006_passenger_audit_policy.sql`: additive upgrade that installs the missing policy only if absent. It leaves current policies, records and permissions otherwise unchanged. Allowed actions are only `TRAVEL_INTENT_UPDATED` and `TRAVEL_INTENT_CONFIRMED`, for the authenticated passenger's own actor/workspace/profile with current membership.
- `src/server/db.ts`: exports the existing `migrateLocal()` function so the regression test exercises the actual startup migration runner; its behavior is unchanged.
- `tests/passenger-migration.test.ts`: reconstructs the early-005 schema, reproduces the exact 42501 failure, runs the upgrade, retries using the same session/conversation/version, confirms the request, and verifies preservation, repeated-startup safety, stale-version rejection and denial of cross-account or unrelated audit writes.

Migration 005 is not rewritten or replayed. RLS is not disabled, passenger roles are not elevated, and the audit write is not moved to a privileged connection. The transaction still requires both message persistence and audit insertion to succeed.

## Why previous tests passed

Earlier unit and browser tests created fresh databases from the final version of migration 005, which already included the audit policy. They tested the new-install path, not an existing database that had recorded an earlier 005. The new regression explicitly covers that upgrade path.

Applying 006 to the diagnosis copy preserved conversation IDs/state/versions and session/trip/audit counts. Retrying the exact message then saved BLR → BOM, INR 5,000 and local-parser state successfully. Only the temporary copy received this test mutation.

## Verify in the existing browser session

1. Stop your current development server normally (Ctrl+C in its terminal). Do not delete `.triprescue`, clear cookies or end the passenger session.
2. Restart with `npm run dev` from this project directory. Keep the same hostname and port you used before.
3. Refresh the existing browser tab. The first database initialization applies migration 006 once; a restart matters because the database handle is cached across development hot reloads.
4. Retry the original request. The failed transaction did not consume a conversation version or save a partial message.
5. Expect the interpreted BLR → BOM request card. Confirm it, then reload to verify persistence. DevTools should show a successful message response rather than HTTP 500. Dates still resolve using the current Asia/Kolkata date; if today's requested morning has passed, an ordinary clarification is correct.

No external APIs, flight offers, booking, payment, monitoring or Stage 2 functionality is enabled by this repair. See VALIDATION.md for the final verification results.

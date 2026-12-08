# Free educational deployment

No remote deployment is implied by a passing local build. Accounts and credentials must belong to the user; no billing should be activated.

## Supabase

Create a Free project. Disable public sign-ups and invite pilot users through the dashboard. Set their passwords using the invitation flow provided by Supabase; the application has no signup endpoint. Keep passenger examples synthetic. Set Supabase site URL/redirect settings to the actual application origin.

Set DATABASE_URL to the verified Supabase pooler connection string (server-only), SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, APP_ORIGIN, and a randomly generated WORKER_SECRET of at least 32 characters. Use the provider's recommended TLS connection settings and certificate validation; do not use rejectUnauthorized=false. Keep LOCAL_DEMO unset on hosted deployments.

Run `npm run db:migrate`. Set PILOT_ADMIN_USER_ID to the existing invited user's UUID and run `npm run db:seed`. This creates one workspace membership; it never inserts local demo personas into the hosted database. Add other invited users to workspace_members as the owner, with admin, agent_operator, or viewer roles. Only server-authenticated transactions may access operational tables; do not add permissive PostgREST policies.

## Vercel

Import the repository into the user's Vercel account as a Next.js project; use the non-commercial Hobby plan only for the educational evaluation. Set Node 24, install `npm ci`, build `npm run build`. Configure the server-only environment above, with APP_ORIGIN matching the actual HTTPS deployment URL. Do not expose DATABASE_URL, provider keys, or WORKER_SECRET as NEXT_PUBLIC variables. Preview deployments need an explicitly matching origin and a separate synthetic test workspace/database.

The server uses pg for hosted storage; it never initializes local PGlite on Vercel. Enable provider adapters only after confirming their accounts are free and non-billing. Set FREE_PROVIDERS_CONFIRMED=1 only then. Missing optional keys leave the core synthetic workflow usable.

## Smoke tests before invitations

Sign in with the invited admin; create a synthetic trip and complete the case workflow. Repeat with viewer, second workspace, revoked member, expired session, stale approval, and duplicate observation. Verify cross-origin mutation rejection, no private caching, and no keys in browser bundles. Exercise worker secret rejection and a leased job restart. Check deployment logs, restore a backup into an empty separate database, and confirm rollback to a previous deployment. These hosted checks are pending until the accounts are configured.

Configure n8n on a local machine using its Community edition. The hosted app is reachable while n8n initiates outbound HTTPS requests; no public tunnel to the laptop is required. If the laptop is asleep, work waits durably. Never claim unattended 24/7 monitoring with this topology.

## Provider setup

- Aviationstack: Free non-commercial plan; manual checks only; app cap 80/month; verify actual airport/flight coverage. Receipt time is not upstream freshness.
- Amadeus: development/test base URL is hardcoded; no production booking client exists. Only verified Indian airport offsets are normalized; unknown airports require review. Test results stay labeled TEST_DATA.
- Gemini/Pinecone: no personal data; configure reviewed corpus and matching vector dimensions (inspect embed output before creating an index). Pinecone free index setup is manual; record its account limits. Index each workspace namespace. AI output selects existing clause IDs only.
- Groq: configure free transcription; synthetic recordings only; no app recording storage. Browser playback may vary by device and voice availability.

Current vendor quotas/terms can change. Check each dashboard before enabling calls. A zero app cost estimate does not imply an unlimited or permanently free service.

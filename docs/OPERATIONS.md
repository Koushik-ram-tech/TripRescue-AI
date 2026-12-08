# Operating and recovery guide

## Start and observe

Run `npm run dev` for the local loopback demo. For production preview use `npm run build` then `npm start`; stop a running dev process first. View queued/failed jobs and measured runs in Activity. Configure a random WORKER_SECRET in .env.local; `npm run worker` processes one job per eligible workspace (up to ten workspaces per call). Import automation JSON for scheduled sessions. No provider keys are required for the synthetic scenario.

## n8n

Use free self-hosted Community; Docker is optional and is not installed by this project. Exported files in automation contain no secrets. Create an HTTP Header Auth credential named TripRescue worker header with header Authorization and value Bearer followed by the generated worker secret. Select that credential in every HTTP Request and Webhook node. Set TRIPRESCUE_APP_ORIGIN in the n8n environment. Import recovery, maintenance, and error workflows. Assign the error workflow to the others in n8n settings, and test manually before activation.

Recovery runs every minute or through an authenticated webhook; it claims durable work and produces an operational report. The daily workflow fetches fixed official policy sources into draft review records, applies retention/overdue escalation, and reports counts. The error workflow records a redacted persistent application alert. External Slack/email delivery is not configured or sent. Do not add it without a separately authorized destination. n8n exports are backed up source, not evidence of executed workflows. Version compatibility and real import/execution require local n8n verification.

## Recover a failed workflow

Timeout or rate-limit errors preserve the case. Job attempts use an exponential delay and stop after three attempts; interrupted leases can be reclaimed after 60 seconds. Review source evidence and the recorded error code. Admin replay returns a failed job to PENDING. Run the worker and verify DONE plus one case/timeline outcome. Never manually mark a case resolved to clear an infrastructure alert.

## Backups and restoration

Stop the local server before running CLI commands against its PGlite directory. `npm run db:backup` writes an ignored mode-0600 JSON snapshot in backups/. It contains private memberships, contacts, and case data. Store it on access-controlled storage, do not upload it to chat/Git, and delete backups older than 30 days. The export runs in one database transaction; the automated restore test checks relationships and refuses overwriting a nonempty database.

For a hosted restoration, point DATABASE_URL at an empty separate database, run migrations, then use `CONFIRM_EMPTY_RESTORE=1 npm run db:backup -- --restore /absolute/path/backup.json`. Restore refuses any populated application table. Inspect row counts and RLS before switching the app. A backup command is not disaster recovery until a restore has been rehearsed.

## Retention and deletion

Run worker/maintenance daily during supervised evaluation sessions. It deletes trips and dependent records older than 30 days, audit/run/lead/contact/analytics/alert records past the retention period, expired cache, and stale rate buckets. It marks overdue follow-ups. If n8n is off, retention is overdue until maintenance runs; do not promise wall-clock deletion while the laptop is unavailable. Rotate local artifacts and backups separately. Fulfil a specific deletion request through a reviewed owner operation; no generic destructive browser tool exists.

## Credentials and incidents

Rotate a provider key in the provider console, update server/n8n secrets, redeploy/restart, and verify the old credential fails. Rotating WORKER_SECRET immediately revokes workers with the old secret. Hosted auth uses getUser and current database membership on requests. Remove membership to revoke workspace access. Never print a connection URL, request body, audio, PNR, contact email, or provider error containing a secret. Unexpected API errors return a generic user message.

When quota is exhausted, stop calls and show the explicit provider error. There is no paid failover. Free Supabase pausing and unavailable n8n are expected operating limitations. Restore service, then replay durable work. Use Vercel's previous deployment for application rollback; take a backup before schema changes and use forward migrations for repair.

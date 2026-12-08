# Local n8n setup and verification

**20 November 2026 update:** Docker/n8n are installed and the existing published workflow has demonstrably processed a new synthetic delay and cancellation (executions 161 and 164). Keep only one scheduler active. RAG execution failed with verified response-validation/HTTP-429 errors; see `docs/STAGE_4.md`.

Historical setup status from 18 November: Docker CLI, Docker Desktop and n8n were not found during that verification. **At that earlier checkpoint, no workflow was imported, published or executed in n8n.** The Compose/workflow files are prepared; do not use CLI-worker test results as n8n evidence.

## Installation in progress — 18 November 2026

The user is installing Docker Desktop after `docker --version` returned `command not found`. A fresh preflight check still found no Docker CLI in this terminal. The application and existing CLI worker can remain running during installation; no process was stopped and no scheduler was activated.

After installation, launch Docker Desktop and wait until its engine is running. Open a **new terminal** so its CLI/PATH setup is picked up. From the TripRescue repository run:

```sh
node scripts/n8n-preflight.mjs
```

This read-only helper checks Docker CLI, Compose, engine availability, Compose configuration and inactive/authenticated workflow defaults. It does not start containers or read credentials. If Docker is still not found, inspect Docker Desktop's CLI installation settings; do not change application networking to work around a missing CLI. A successful preflight is **not** n8n execution evidence.

## Install and start

1. Install [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/) for your chip (Apple Silicon or Intel), launch it and finish its setup. Educational/personal use is covered by Docker's free-use terms; no paid plan is needed for this local demonstration. Follow the installed version's supported-macOS requirements.
2. Docker Desktop **4.34 or later** is required for this setup. Enable **Settings → Resources → Network → Enable host networking**, apply and restart. [Official host-network documentation](https://docs.docker.com/engine/network/drivers/host/) explains this bidirectional localhost connection. Host networking is incompatible with Enhanced Container Isolation; do not disable an organization's managed protection—use the CLI worker until an approved configuration exists.
3. Keep Next.js bound to `127.0.0.1`. Do **not** bind it to `0.0.0.0`, add public ports, trust arbitrary origins, or replace host/auth checks. Host networking lets this container call `http://127.0.0.1:3000` without changing application security. This Docker path still needs runtime connectivity verification.
4. From the repository root:

   ```sh
   docker --version
   docker compose version
   docker compose -f automation/n8n/compose.yaml config
   docker compose -f automation/n8n/compose.yaml up -d
   docker compose -f automation/n8n/compose.yaml logs --tail=50 n8n
   ```

5. Open `http://localhost:5678` and create the **local** n8n owner account. The container listens only on loopback and uses persistent `n8n_data` storage. The image is pinned to **2.48.4**, reported stable in the official installation documentation when checked on 18 November 2026. It was not downloaded/tested here.
6. n8n generates its encryption key on first launch in `/home/node/.n8n`, retained in the volume, and encrypts saved credentials. Back up that volume securely. Never remove it or use `down -v` as a restart procedure. See [n8n encryption-key documentation](https://docs.n8n.io/hosting/configuration/configuration-examples/encryption-key/).

## Import, authenticate and verify

1. Keep the existing CLI worker available while installing/importing n8n. Before manually executing the workflow or publishing its schedule, stop only the `npm run worker` terminal with Ctrl-C. Do not kill unrelated Node processes. Keep Next.js running.
2. In n8n import `automation/synthetic-monitoring.workflow.json`. It is inactive by default and has a ten-second Schedule Trigger and an HTTP Request node.
3. Create an n8n **Header Auth** credential: header name `Authorization`, value `Bearer <your existing WORKER_SECRET>`. Copy the value privately from your local configuration, not into chat, workflow JSON, query parameters or screenshots. Assign this credential to the HTTP Request node, replacing `CONFIGURE_IN_N8N`.
4. Verify the node URL is `http://127.0.0.1:3000/api/v1/worker/run` (adjust the port only if the app uses another port). Execute manually. HTTP 200 may contain empty arrays when no jobs are due; that is connectivity evidence, not disruption evidence. A 401 indicates a missing/wrong credential. A 429 means rate limiting is working; stop duplicate schedulers and wait. Connection failure means the Docker host-network path/server is not ready—do not relax protections.
5. Publish the workflow. Create a synthetic reservation in TripRescue and close its browser tab completely. Keep n8n and Next.js running. In n8n **Executions**, inspect the schedule timestamp, HTTP response, synthetic job outcome and subsequent investigation outcome. Investigations may be SKIPPED or retried if the model is unavailable; do not describe these as successful inference.
6. Reopen TripRescue after cancellation. The recovery region should show saved evidence and either validated OpenRouter provenance or the explicit unavailable/disabled state.
7. Repeat the HTTP node after success. It must not create another case. Stop/restart the n8n container around the cancellation deadline to demonstrate pending-job recovery. A claimed RAG job can take up to 90 seconds after a crash to reclaim its lease.

## Evidence checklist for each verification

Capture genuine execution ID, workflow ID, schedule timestamp, HTTP node response, job/case IDs, and resulting passenger recovery screen. Redact authorization values, cookies and credential screens. Retain a second repeated-run result showing no duplicate work. Record Docker/n8n versions and the machine's timestamp. No fabricated screenshots or timestamps are supplied.

Retries are bounded in n8n and again in Postgres. The existing shared limit is 20 worker requests/minute. Use one scheduler in normal operation. Workflow execution data is retained for seven days in this local configuration. Stop with `docker compose -f automation/n8n/compose.yaml stop`; start again with `up -d`. No public hosting or cloud trial is part of this setup.

# Independent publication snapshot — 7 December 2026

This directory was exported from the reviewed staged application snapshot, not cloned from the development repository. Its Git object database is newly initialized. No development commits, branches, author metadata, reflogs, alternate object stores or original remote configuration were copied. No commit or push has been made.

The 194-file publication snapshot includes application source, configuration templates and lockfile, tests, evaluation fixtures, scripts, n8n workflow definitions, migrations, documentation and the three approved travel photos with attribution. Source and configuration are unchanged except `.gitignore`; publication documentation clarifies excluded material and historical verification claims.

## Exclusions

The faculty PowerPoint and its embedded metadata; original `.git` history; `.env.local` and other credential files; `.triprescue` databases and passenger records; ngrok authentication files; logs, backups, generated artifacts and test reports; installed dependencies/build output; unused Nexus reference project and its imagery; raw official policy PDFs/HTML and extracted corpus are not included. Apache license text for adapted Nexus code and the travel-photo license manifest are retained.

## Setup and remaining limitations

Use Node 24 (`nvm use`), `npm ci`, and `test -f .env.local || cp .env.example .env.local`, then configure only your own authorized credentials. No credential or runtime database accompanies this snapshot. Provider configuration defaults remain disabled; local fallback is explicitly labeled.

Follow [data setup](../data/README.md) for the separately required authorized policy bundle. Full RAG and tests that read it cannot be claimed reproducible until this evidence is supplied/regenerated and reviewed. Production builds require access to the configured web-font service. Existing GitHub Actions calls browser tests without a worker secret; CI needs a separate configuration review. Neither issue was hidden or fixed by changing application functionality.

Historical test and live-provider reports are retained as documentation only. Their ignored local artifacts are not included. This publication preparation does not rerun provider calls, builds or application tests.

## Publication controls

The target remote is `https://github.com/Koushik-ram-tech/TripRescue-AI.git`; GitHub confirmed it is private during preparation. Local commit identity uses the account's ID-based GitHub noreply address, not its personal email. No tokens are stored in the remote URL or local Git configuration.

The final file list and redacted scan evidence are kept under ignored `artifacts/publication-review/` for local review. Only publish after the user explicitly approves the verified clean snapshot. Use a normal `main` push, never `--force`, `--mirror` or `--all`.

# StudyVault

StudyVault is a runnable microservice application for personal file management. It includes a React frontend, an nginx gateway, four FastAPI services, Keycloak authentication, PostgreSQL, MongoDB, S3-compatible object storage, and an ELK-based logging stack.

For the full deployment runbook, including local IP access, Cloudflare-backed public hosting, firewall notes, and day-2 Docker commands, use [docs/deployment.md](docs/deployment.md).
For the public API reference, use [docs/api.md](docs/api.md).
For local secret-handling rules and the `.env` workflow, use [docs/security.md](docs/security.md).

Before any non-local deployment, set `KEYCLOAK_DB_PASSWORD`, `KC_BOOTSTRAP_ADMIN_PASSWORD`, `KEYCLOAK_ADMIN_PASSWORD`, and `STUDYVAULT_INTERNAL_TOKEN` in `.env` to non-default secrets. If `KEYCLOAK_ADMIN_PASSWORD` is unset, the activity-service admin client falls back to `KC_BOOTSTRAP_ADMIN_PASSWORD`.

## What It Does

- normal users can register, sign in, create folders, browse nested folders, upload and download files, rename and move items, send items to trash, restore items, search metadata, and review recent activity
- the Drive UI uses a grid-based workspace with single-select tiles, breadcrumb navigation, double-click folder open, a right-side details or activity panel, and a collapsible sidebar
- uploads support multi-file queueing, per-file progress, a processing state after bytes finish uploading, retry and dismiss for failures, automatic dismissal after success, and external drag-and-drop onto the current Drive surface, folders, and breadcrumbs
- search and Drive actions prefer local or inline recovery for create-folder, rename, move, upload, search, and auth/session failures instead of routing every problem through a single global banner
- admins sign in to a separate admin console
- admins can list users, enable or disable accounts, grant or revoke the `studyvault_admin` role, reset passwords, inspect audit events, review service health, and see recent errors

Public API routes exposed through the gateway are versioned under `/api/v1/...`.
The gateway is the only intended ingress. In the default local setup and the documented Cloudflare Tunnel deployment, it stays bound to `127.0.0.1:8080`. Every other mapped host port is for localhost-only admin or troubleshooting access unless you explicitly widen the bind addresses.

## Default Stack

- app and auth gateway: `http://localhost:8080`
- raw Keycloak container: `http://127.0.0.1:8081`
- Kibana: `http://127.0.0.1:5601`
- Elasticsearch: `http://127.0.0.1:9200`
- PostgreSQL: `127.0.0.1:5432`
- MongoDB: `127.0.0.1:27017`

By default, `file-service` expects an external S3-compatible endpoint from `.env` through `FILE_S3_ENDPOINT`, `FILE_S3_ACCESS_KEY`, `FILE_S3_SECRET_KEY`, `FILE_S3_BUCKET`, and `FILE_S3_REGION`. The configured bucket must already exist and be accessible to those credentials.

## Persistence Boundary

Treat these systems as one durable state boundary:

- Keycloak users and realm state
- catalog-service PostgreSQL metadata
- MinIO or other S3-compatible object storage

StudyVault stores ownership with the Keycloak user id (`sub`) through `owner_id`. Recreating a user with the same username or email does **not** restore access to old files if Keycloak or catalog state was lost.

Operational rule:

- normal upgrade: `docker compose ... up -d --build`
- stop without deleting data: `docker compose ... down`
- destructive reset only when intentionally wiping auth and metadata too: `docker compose ... down -v`

If `FILE_S3_*` points at a dedicated external MinIO or S3 bucket, do not pair that with disposable Keycloak or Postgres state. Otherwise blobs can survive while every owning account disappears.

If you want to run the bundled MinIO container for local development, start Compose with the optional `local-minio` profile and set `.env` like this:

```dotenv
FILE_S3_ENDPOINT=http://minio:9000
FILE_S3_ACCESS_KEY=minioadmin
FILE_S3_SECRET_KEY=minioadmin
FILE_S3_BUCKET=studyvault-files
FILE_S3_REGION=us-east-1
```

When the bundled `local-minio` profile is enabled, StudyVault now auto-creates the `FILE_S3_BUCKET` bucket during `file-service` startup if it is missing and the supplied credentials have bucket-creation rights. Dedicated external MinIO deployments should still pre-create the bucket unless those credentials are intentionally allowed to create it.

Local MinIO endpoints when that profile is enabled:

- MinIO API: `http://localhost:9000`
- MinIO console: `http://localhost:9001`

## Seeded Accounts

- user: `demo` / `demo123`
- app admin: `admin` / `admin123`

Self-registration is enabled through Keycloak. New users can create accounts from the frontend login screen.

## Run Locally

From `StudyVault`:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
docker compose -f infra/docker/compose/docker-compose.yml up -d --build
```

`requirements.in` is the human-edited dependency source. `requirements.txt` is the compiled lockfile used by local installs, CI, and Docker builds. When direct Python dependencies change, regenerate the lockfile on Python 3.12 so it matches CI and Docker builds, for example with `python3.12 -m piptools compile --output-file requirements.txt requirements.in`. Compiling on older Python versions can mis-handle environment-marked transitive dependencies and break container builds.

Use `.env.example` as the template for `.env` when starting the Docker Compose stack. Do not pass `.env.test` to `docker compose --env-file`; that file uses fake hosts such as `keycloak.test` and `catalog.test` for Python tests, not real container-to-container networking.

The default `.env.example` bind addresses keep the gateway, admin tooling, and database ports on `127.0.0.1`. In the documented Cloudflare Tunnel deployment, keep the gateway on `127.0.0.1:8080` and leave UFW closed for inbound `8080`; `cloudflared` connects to that local port and publishes the public hostname through Cloudflare.
The frontend Vite dev and preview host allowlist follows `STUDYVAULT_PUBLIC_BASE_URL`. If you need extra alias hostnames or temporary tunnel names, add them to `STUDYVAULT_FRONTEND_ALLOWED_HOSTS` as a comma-separated list.

For ordinary upgrades, prefer restarting in place:

```bash
docker compose -f infra/docker/compose/docker-compose.yml up -d --build
```

Avoid `docker compose ... down -v` unless you intentionally want to remove Keycloak users, catalog ownership metadata, and every other local persistent volume together.

For the bundled local MinIO container instead of a dedicated external MinIO service, run this from the repo root (`nuiks/`):

```bash
sudo docker compose --profile local-minio --env-file StudyVault/.env.example -f StudyVault/infra/docker/compose/docker-compose.yml up -d --build
```

To validate the stack:

```bash
PYTHONPATH=. .venv/bin/pytest -q
npm run build --prefix apps/frontend
python3 tests/smoke/runtime_smoke.py
docker compose -f infra/docker/compose/docker-compose.yml config
```

Use [tests/README.md](tests/README.md) for the current test taxonomy, targeted `pytest` commands, smoke-test flow, and Playwright coverage details.

From the repo root, use the StudyVault-local virtualenv explicitly:

```bash
cd StudyVault && PYTHONPATH=. .venv/bin/pytest -q
```

Frontend browser E2E is available, but Playwright requires Node 18+.
Start the stack from the repo root (`nuiks/`) with:

```bash
sudo docker compose --profile local-minio --env-file StudyVault/.env.example -f StudyVault/infra/docker/compose/docker-compose.yml up -d --build
```

Then run Playwright from `nuiks/StudyVault/apps/frontend`:

```bash
cd StudyVault/apps/frontend
npm ci
npx playwright install --with-deps chromium
PLAYWRIGHT_BASE_URL=http://localhost:8080 ELASTICSEARCH_URL=http://localhost:9200 npm run test:e2e
```

The profile-menu `Manage Account` link uses a Keycloak-generated account-console URL so the browser keeps Keycloak's native `referrer` and `referrer_uri` parameters. The gateway also splits `/realms/` throttling so login and token actions remain limited without over-throttling normal account-console navigation.

Kibana dashboards are bootstrapped from `infra/kibana/studyvault-observability.ndjson`. When you update dashboards from the Kibana UI, export saved objects to `infra/kibana/export.ndjson`, then regenerate the repo-safe bundle with:

```bash
python3 infra/scripts/normalize_kibana_export.py
```

## Repository Layout

- `apps/` runnable services and frontend
- `packages/` shared backend and future shared frontend code
- `infra/` compose, nginx, Keycloak, Postgres bootstrap, and observability config
- `tests/` unit, service, integration, fixtures, and smoke coverage
- `docs/` deployment and operational notes plus the docs index
- product requirements reference at the StudyVault root

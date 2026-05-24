# StudyVault Test Guide

Run most commands from `StudyVault/` unless a command explicitly says otherwise.

## Prerequisites

Create the Python environment once:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

Edit direct Python dependencies in `requirements.in`, then regenerate the pinned `requirements.txt` install lockfile on Python 3.12 with `python3.12 -m piptools compile --output-file requirements.txt requirements.in` so it stays aligned with CI and Docker.

Frontend browser tests use the frontend package dependencies:

```bash
cd apps/frontend
npm install
```

## Test Layout

The `tests/` directory contains the Python-based automated test suites:

- `tests/unit/`
  - shared library and helper behavior
  - examples: auth JWKS handling, logging, backend-common models, purge worker, response headers
- `tests/services/`
  - service-level API and repository tests with fakes/in-memory adapters
  - subdirectories:
    - `activity-service/`
    - `catalog-service/`
    - `file-service/`
    - `search-service/`
- `tests/integration/`
  - multi-service workflow checks without requiring the full browser stack
  - current example: upload flow
- `tests/smoke/`
  - local stack verification against Docker Compose
  - validates service health, auth stack readiness, observability assets, and runtime endpoints
- `tests/fixtures/`
  - reusable files for tests

Browser end-to-end tests are not under `tests/`; they live in:

- `apps/frontend/tests/e2e/studyvault.spec.ts`

## Fast Commands

Run all Python tests:

```bash
PYTHONPATH=. .venv/bin/pytest -q
```

Run a single Python file:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/unit/test_auth_jwks.py
```

Run a single test by name:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/services/file-service/test_file_api.py -k "upload_rejects_empty_content"
```

Run frontend typecheck/build:

```bash
npm run build --prefix apps/frontend
```

## Python Test Suites

### Unit tests

Run only unit tests:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/unit
```

These should not need Docker Compose.

### Service tests

Run all service tests:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/services
```

Run one service only:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/services/catalog-service
PYTHONPATH=. .venv/bin/pytest -q tests/services/file-service
PYTHONPATH=. .venv/bin/pytest -q tests/services/search-service
PYTHONPATH=. .venv/bin/pytest -q tests/services/activity-service
```

These tests usually rely on `tests/conftest.py`, which:

- injects test environment variables
- rewrites old public test paths like `/api/...` to `/api/v1/...`
- loads service apps directly with in-memory fakes

The catalog repository suite also includes one optional PostgreSQL-backed regression test for dialect-specific partial-index behavior. To run it, point `STUDYVAULT_TEST_POSTGRES_URL` at a disposable PostgreSQL database and run:

```bash
STUDYVAULT_TEST_POSTGRES_URL='postgresql+psycopg://user:password@127.0.0.1:5432/test_db' \
PYTHONPATH=. .venv/bin/pytest -q tests/services/catalog-service/test_catalog_repository.py -k postgres
```

That optional test recreates the catalog schema with `drop_all()` / `create_tables()`, so do not aim it at your main local StudyVault database.

### Integration tests

Run integration tests:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/integration
```

Current coverage is lightweight and focused on cross-service behavior.

## Docker Compose Smoke Tests

These expect the full local stack to be running.

Start the stack:

```bash
docker compose -f infra/docker/compose/docker-compose.yml up -d --build
```

If your user needs elevated permissions, use `sudo docker compose ...`.
Use `.env.example` as the template for the runtime `.env` file. Do not run Compose with `.env.test`; it is a fake-host test fixture file for Python tests and will break inter-container URLs like `catalog-service` and `keycloak`.

Run smoke tests:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/smoke/test_compose_assets.py
python3 tests/smoke/runtime_smoke.py
```

What the smoke checks cover:

- Compose services become healthy
- Keycloak realm/bootstrap wiring
- PostgreSQL and MongoDB readiness
- gateway/frontend runtime availability
- Elasticsearch/Kibana/Logstash/Metricbeat observability setup
- structured logs reaching Elasticsearch

Stop the stack when finished:

```bash
docker compose -f infra/docker/compose/docker-compose.yml down -v
```

## Frontend End-to-End Tests

Start the stack from the repo root (`nuiks/`) with:

```bash
sudo docker compose --profile local-minio --env-file StudyVault/.env.example -f StudyVault/infra/docker/compose/docker-compose.yml up -d --build
```

Then run these from `nuiks/StudyVault/apps/frontend`:

```bash
PLAYWRIGHT_BASE_URL=http://localhost:8080 ELASTICSEARCH_URL=http://localhost:9200 npm run test:e2e
```

Equivalent direct Playwright command:

```bash
PLAYWRIGHT_BASE_URL=http://localhost:8080 ELASTICSEARCH_URL=http://localhost:9200 npx playwright test tests/e2e/studyvault.spec.ts
```

The Playwright run now captures reusable authenticated storage state for the seeded `demo` and `admin` accounts before the main specs execute. That setup runs automatically; you do not need to log in manually between tests.

Useful options:

```bash
npx playwright test tests/e2e/studyvault.spec.ts --grep "admin login"
npx playwright test tests/e2e/studyvault.spec.ts --headed
npx playwright test tests/e2e/studyvault.spec.ts --project=chromium
```

Required environment variables:

- `PLAYWRIGHT_BASE_URL`
  - normally `http://localhost:8080`
  - should point at the nginx gateway for the rebuilt Compose stack
- `ELASTICSEARCH_URL`
  - normally `http://localhost:9200`
  - used by tests that verify log ingestion

Recommended workflow for E2E:

1. rebuild the Compose stack after backend or frontend code changes
2. wait for healthy services
3. run the targeted Playwright tests first
4. run broader Playwright coverage only if needed
5. shut the stack down afterward if you started it for the test run

## High-Value Playwright Coverage

Current browser coverage focuses on the workflows most likely to regress in the current Drive UI:

- Drive grid navigation, including single-select and double-click folder open
- external drag-and-drop onto the Drive surface, folder tiles, and breadcrumbs
- shared upload queue behavior, including progress, processing state, retry, dismiss, and auto-dismiss on success
- admin UI navigation across users, audit, health, and errors surfaces
- local error handling for move conflicts, upload failures, search validation, and auth recovery

## Common Targeted Commands

Run only auth and logging unit tests:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/unit/test_auth_jwks.py tests/unit/test_logging.py
```

Run only file-service tests:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/services/file-service/test_file_api.py
```

Run only search-service tests:

```bash
PYTHONPATH=. .venv/bin/pytest -q tests/services/search-service/test_search_api.py
```

Run one Playwright scenario group:

```bash
PLAYWRIGHT_BASE_URL=http://localhost:8080 ELASTICSEARCH_URL=http://localhost:9200 npx playwright test tests/e2e/studyvault.spec.ts --grep "upload|search|activity"
```

## Notes

- `PYTHONPATH=.` is required for the Python tests in this repository layout.
- Service tests do not normally require the Compose stack.
- Smoke tests and Playwright do require the Compose stack.
- If Playwright appears to be exercising stale code, rebuild the Compose stack before rerunning it.
- The currently validated local E2E path uses `sudo docker compose --profile local-minio --env-file StudyVault/.env.example -f StudyVault/infra/docker/compose/docker-compose.yml up -d --build` from the repo root.

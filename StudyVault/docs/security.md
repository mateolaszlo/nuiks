# StudyVault Security Notes

## Local `.env` workflow

Use `StudyVault/.env.example` only as the template for the local runtime file:

```bash
cp .env.example .env
```

`StudyVault/.env` is expected for local Docker Compose runs, but it is a local secret file. Do not commit it, copy it into screenshots, paste it into tickets, or share it outside the local machine where you run StudyVault.

`StudyVault/.env.test` is not a runtime secret file. It is a Python test fixture that intentionally uses fake hosts like `keycloak.test` and `catalog.test`, and it must not be passed to `docker compose --env-file`.

## Sensitive values

Before any shared, staged, or internet-exposed deployment, replace these defaults with unique secrets:

- `KEYCLOAK_DB_PASSWORD`
- `KC_BOOTSTRAP_ADMIN_PASSWORD`
- `KEYCLOAK_ADMIN_PASSWORD`
- `STUDYVAULT_INTERNAL_TOKEN`
- `FILE_S3_SECRET_KEY`

Treat any committed value for database URLs with embedded passwords, Keycloak admin credentials, MinIO secrets, private keys, or `STUDYVAULT_INTERNAL_TOKEN` as a secret leak and rotate it immediately.

## Log safety

Safe local troubleshooting logs include request and event metadata such as:

- service name and request id
- request path, route template, method, status, and duration
- host header, client IP, forwarded-for source, and user agent
- non-secret structured event names and operational status fields

Sensitive values must stay redacted in logs and must not be copied into tickets, dashboards, or screenshots:

- `Authorization`
- `Cookie`
- `Set-Cookie`
- `X-Internal-Token`
- passwords and temporary passwords
- reset links and reset secrets
- bearer tokens or other token values
- database URLs or any credential-bearing connection strings

Kibana, Elasticsearch, and Logstash are local troubleshooting surfaces. Keep them bound to `127.0.0.1` unless you are in a short-lived debugging session, and do not expose log dashboards publicly.

Gateway rate-limit events currently appear through nginx JSON access logs. Treat `status_code: 429` entries from the `gateway` service as the baseline security signal for throttled auth, upload, search, and admin routes.

## GitHub Actions workflow review

StudyVault CI uses only first-party GitHub-maintained actions: `actions/checkout`, `actions/setup-python`, `actions/setup-node`, `actions/upload-artifact`, and `actions/download-artifact`, pinned to trusted major version tags. Secret scanning and image scanning run through reviewed direct tool invocations instead of adding extra third-party GitHub Actions for gitleaks or Trivy, and the professor-facing Cloudflare Pages dashboard deployment still runs through a reviewed direct Wrangler CLI invocation. The uploaded dashboard artifacts are sanitized summaries only: step outcomes, pytest totals, Playwright test titles plus pass/fail state, and Trivy severity counts per image. Raw failure text, stack traces, CVE/package details, service logs, and secret-bearing values must not be included.

Keep `.github/dependabot.yml` updating the `github-actions` ecosystem, and require an explicit review before introducing any third-party `uses:` action into the workflow.

## OWASP baseline review

For the repo-grounded OWASP Top 10 baseline review, see [owasp-review.md](owasp-review.md). That document records the current controls, residual risks, and the concrete follow-up tasks that remain tracked in `IMPLEMENTATION_PLAN.md` section `6.15.7`.

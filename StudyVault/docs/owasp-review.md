# OWASP Top 10 Baseline Review

This document maps the current StudyVault implementation to the OWASP Top 10 categories referenced in `IMPLEMENTATION_PLAN.md` section `6.15.7`.

Review date: 2026-05-24

## Scope and assumptions

- Scope is the current StudyVault repository state: gateway, frontend, backend services, Compose topology, Keycloak realm template, CI workflow, and the professor-facing Cloudflare dashboard.
- This is a baseline design and implementation review, not a penetration test.
- Status values:
  - `Pass`: controls are present and the remaining risk is normal for the current scope.
  - `Partial`: meaningful controls exist, but a concrete hardening gap or operational limitation remains.
  - `Gap`: the category has an unaddressed issue that should become tracked work.

## Architecture context

- Public traffic terminates at the nginx gateway and frontend, with Keycloak handling identity and the backend services handling catalog, file, search, and activity concerns behind the gateway.
- Service-to-service operations use internal Compose networking plus `STUDYVAULT_INTERNAL_TOKEN`-protected routes for indexing and similar internal-only flows.
- PostgreSQL, MongoDB, MinIO, and the ELK stack stay behind the public ingress path, with observability ports documented as local-only surfaces by default.
- CI runs secret, dependency, image, and test gates in GitHub Actions, then publishes a sanitized latest-run dashboard to Cloudflare Pages for professor-facing CD visibility.

## Summary

| Category | Status | Key repo evidence | Follow-up |
| --- | --- | --- | --- |
| A01 Broken Access Control | Pass | Owner-scoped service queries, admin-role checks, internal-token routes, localhost-only service exposure | None |
| A02 Cryptographic Failures | Partial | JWT issuer/audience validation, secret redaction, HSTS on HTTPS, but deployment docs still allow Cloudflare Flexible mode | Track origin-side TLS / Full-Strict path |
| A03 Injection | Pass | SQLAlchemy/Mongo query construction, regex escaping in search, request validation, no user-controlled shell execution | None |
| A04 Insecure Design | Partial | Temporary-password flow is deliberate and bounded, but browser-visible temporary credentials remain a design tradeoff | Documented risk, no immediate code task |
| A05 Security Misconfiguration | Partial | TrustedHost, CORS, CSP, non-root/read-only hardening, localhost-only observability, but public deployment still depends on correct edge config | Address with stronger public TLS posture |
| A06 Vulnerable and Outdated Components | Pass | `pip-audit`, `npm audit`, Trivy image scanning, Dependabot for GitHub Actions | None |
| A07 Identification and Authentication Failures | Partial | Keycloak-backed auth, JWT validation, gateway rate limiting, but no explicit brute-force / lockout review is documented in realm config | Track brute-force control review |
| A08 Software and Data Integrity Failures | Partial | Lockfiles, CI scanning, reviewed workflow policy, but actions are pinned to major tags and base images are not digest-pinned | Track stronger pinning/provenance |
| A09 Logging and Monitoring Failures | Pass | Structured request logging, redaction, admin audit views, localhost-only observability surfaces | None |
| A10 SSRF | Pass | Internal service clients use fixed internal URLs; no user-controlled URL fetch path was identified | None |

## A01 Broken Access Control

Status: `Pass`

Current controls:

- Public backend routes consistently depend on shared bearer-token validation via `build_auth_dependency(...)`.
- Catalog, search, and activity queries are scoped to the authenticated user rather than accepting arbitrary owner identifiers from the client.
- Admin operations are exposed through dedicated admin routes and enforced through admin-service checks rather than by frontend affordance alone.
- Internal indexing and delete routes use `build_internal_token_dependency(...)` and are mounted under `/internal/...`, not public API versions.
- Compose keeps backend services, databases, and observability components internal; the gateway is the public choke point.

Evidence:

- `packages/backend-common/studyvault_backend_common/auth.py`
- `apps/catalog-service/app/api/routes.py`
- `apps/search-service/app/api/routes.py`
- `apps/activity-service/app/api/routes.py`
- `infra/docker/compose/docker-compose.yml`

Residual risk:

- The internal token model assumes the gateway/Compose trust boundary. That is acceptable for the current architecture because internal routes are not host-exposed in normal operation.

## A02 Cryptographic Failures

Status: `Partial`

Current controls:

- JWT signature, issuer, and audience checks are enforced in shared auth code.
- Sensitive values such as bearer tokens, internal tokens, temporary passwords, and credential-bearing URLs are redacted before structured logging.
- The nginx gateway emits HSTS only when the forwarded scheme is HTTPS and sets other browser hardening headers.
- GitHub and Cloudflare secrets are not committed and are documented separately from local `.env` handling.

Evidence:

- `packages/backend-common/studyvault_backend_common/auth.py`
- `packages/backend-common/studyvault_backend_common/logging.py`
- `infra/nginx/nginx.conf.template`
- `docs/security.md`
- `docs/cloudflare.md`
- `docs/deployment.md`

Confirmed gap:

- The deployment guidance still permits Cloudflare `Flexible` mode, which leaves the Cloudflare-to-origin hop unencrypted. That is a real cryptographic weakness for any public deployment beyond a disposable lab setup.

Tracked follow-up:

- Add an implementation task to prefer origin-side TLS termination and Cloudflare `Full (strict)` for public deployments.

## A03 Injection

Status: `Pass`

Current controls:

- Search-service escapes user search queries before building Mongo regex filters.
- Public search input is length-limited.
- Repository-layer query construction is structured rather than string-concatenated.
- The current service set does not expose any public user-controlled URL fetch, shell command, or templated SQL execution path.

Evidence:

- `apps/search-service/app/repositories/search.py`
- `apps/search-service/app/api/routes.py`
- service repository and route modules under `apps/*-service/app/`

Residual risk:

- Regex-based search still deserves normal performance monitoring, but the current escaping plus query-length cap keeps this in an acceptable baseline state.

## A04 Insecure Design

Status: `Partial`

Current controls:

- Admin password reset is explicit, admin-only, and now bounded by cache-control and logging redaction work.
- Temporary passwords are treated as sensitive in logs and the frontend notice is intentionally one-time and dismissible.
- Upload fan-out, trash/purge semantics, and admin operations are already documented as explicit product decisions in the implementation plan.

Evidence:

- `IMPLEMENTATION_PLAN.md`
- `apps/activity-service/app/api/routes.py`
- `apps/frontend/src/App.tsx`
- `docs/security.md`

Residual risk:

- Returning a temporary password to the browser is an intentional recovery design choice, not an accidental leak, but it remains a higher-risk pattern than out-of-band reset links or forced first-login reset flows.

Action:

- Record this as a documented design tradeoff, not an immediate implementation defect.

## A05 Security Misconfiguration

Status: `Partial`

Current controls:

- Gateway sets CSP, `X-Content-Type-Options`, `X-Frame-Options`, referrer policy, permissions policy, and conditional HSTS.
- FastAPI apps use `TrustedHostMiddleware` and restricted CORS origins derived from the configured public issuer.
- Generated docs routes are removed from public app instances.
- Repo-built containers now run non-root, read-only where applicable, and with dropped Linux capabilities / no-new-privileges.
- Kibana, Elasticsearch, and Logstash are intentionally bound to localhost in the documented deployment model.

Evidence:

- `infra/nginx/nginx.conf.template`
- `packages/backend-common/studyvault_backend_common/versioning.py`
- `docs/deployment.md`
- `docs/security.md`
- Compose hardening entries in `IMPLEMENTATION_PLAN.md`

Confirmed gap:

- Public deployment safety still depends on correct edge/TLS configuration rather than secure-by-default end-to-end TLS at the origin.

Tracked follow-up:

- Reuse the A02 TLS hardening task rather than opening a second duplicate task.

## A06 Vulnerable and Outdated Components

Status: `Pass`

Current controls:

- CI runs `pip-audit` against the pinned Python lockfile.
- CI runs `npm audit --omit=dev --audit-level=high`.
- CI scans repo-built images with Trivy before release.
- Dependabot tracks the `github-actions` ecosystem.
- Recent hardening work already updated vulnerable frontend and Python dependencies.

Evidence:

- `.github/workflows/studyvault-ci.yml`
- `requirements.txt`
- `StudyVault/apps/frontend/package-lock.json`
- `IMPLEMENTATION_PLAN.md` section `6.15.8`

Residual risk:

- Like any project, this depends on timely updates, but the baseline control set is present.

## A07 Identification and Authentication Failures

Status: `Partial`

Current controls:

- Shared auth code validates JWT algorithm, key id, signature, issuer, audience, and authorized party.
- Missing or invalid bearer tokens are rejected consistently.
- Admin operations are separated from normal user routes.
- Gateway rate limiting exists for auth, auth-navigation, upload, search, and admin surfaces.
- Keycloak realm configuration includes the frontend audience mapper required by the token-validation model.

Evidence:

- `packages/backend-common/studyvault_backend_common/auth.py`
- `infra/nginx/nginx.conf.template`
- `infra/keycloak/studyvault-realm.template.json`
- admin routes in `apps/activity-service/app/api/routes.py`

Confirmed gap:

- The repository does not currently document or enforce explicit Keycloak brute-force detection / lockout settings as part of the realm baseline.

Tracked follow-up:

- Add a task to review and codify brute-force / lockout settings in the Keycloak realm baseline and deployment docs.

## A08 Software and Data Integrity Failures

Status: `Partial`

Current controls:

- Python dependencies are lockfile-pinned.
- The workflow policy restricts GitHub Actions usage to reviewed first-party actions plus direct tool invocation.
- Secret, dependency, and image scans are release gates.
- The Cloudflare dashboard publishes sanitized artifacts only, not raw logs.

Evidence:

- `.github/workflows/studyvault-ci.yml`
- `requirements.txt`
- `docs/security.md`
- `docs/cloudflare.md`

Confirmed gaps:

- GitHub Actions are pinned to trusted major tags, not immutable commit SHAs.
- Repo-built Dockerfiles rely on moving base-image tags rather than digest pinning.

Tracked follow-up:

- Add a task to review stronger action pinning and base-image digest pinning / provenance hardening.

## A09 Logging and Monitoring Failures

Status: `Pass`

Current controls:

- Structured request logging captures route, method, status, duration, host, client IP source, and content-type metadata.
- Sensitive values are redacted before either stdlib JSON logging or structlog JSON rendering.
- Admin audit endpoints expose useful operational history.
- Observability tooling is intentionally local-only by default.

Evidence:

- `packages/backend-common/studyvault_backend_common/logging.py`
- `docs/security.md`
- `apps/activity-service/app/api/routes.py`
- `infra/docker/compose/docker-compose.yml`

Residual risk:

- The current platform is stronger on local observability than automated alerting, but that is not a blocker for the baseline review.

## A10 SSRF

Status: `Pass`

Current controls:

- Shared HTTP clients call fixed internal service URLs and attach internal tokens explicitly where needed.
- No user-facing feature currently accepts arbitrary URLs for the server to fetch.
- Search, upload, auth, and catalog flows are all object/metadata driven rather than URL-fetch driven.

Evidence:

- `packages/backend-common/studyvault_backend_common/http.py`
- downstream clients under `apps/*-service/app/services/`
- `IMPLEMENTATION_PLAN.md` product scope and out-of-scope decisions

Residual risk:

- If a future feature adds URL import, webhook callbacks, or remote document fetch, SSRF must be re-reviewed explicitly.

## Confirmed follow-up tasks

The following items are justified by the current repo state and should stay tracked in `IMPLEMENTATION_PLAN.md` section `6.15.7`:

- add a public-deployment hardening task for origin-side TLS and Cloudflare `Full (strict)` guidance
- add a Keycloak brute-force / lockout baseline review task
- add a software integrity hardening task for stronger GitHub Action pinning and base-image digest pinning

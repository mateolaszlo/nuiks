# Cloudflare Deployment Notes

StudyVault does not automate Cloudflare setup in local development. The full public-host deployment checklist now lives in `deployment.md`.

Use this short Cloudflare-only summary together with the full deployment guide:

1. Point the StudyVault domain or subdomain to the public VM through a proxied `A` record.
2. Set `STUDYVAULT_PUBLIC_BASE_URL` in `.env` to the final `https://` hostname.
3. Keep the app gateway reachable on origin port `8080`.
4. Use Cloudflare SSL/TLS mode `Flexible` unless you add separate origin-side TLS termination.
5. Keep admin and data ports bound to `127.0.0.1` unless you are temporarily troubleshooting.
6. Browse the app through the Cloudflare-backed `https://` hostname, not the raw VPS IP or `:8080`, because Keycloak PKCE and secure-context auth bootstrap depend on the browser-facing HTTPS origin.
7. The nginx gateway derives `X-Forwarded-Proto` from Cloudflare headers so Keycloak still sees HTTPS even though the origin hop remains plain HTTP on port `8080`.
8. The nginx gateway restores the real client IP from `CF-Connecting-IP` only for trusted Cloudflare proxy ranges, so nginx rate limits continue to apply per visitor instead of per Cloudflare edge address.
9. When Cloudflare publishes new proxy ranges, refresh `infra/nginx/cloudflare-realip.conf` so the trust list stays current.
10. If the browser console shows `Content-Security-Policy-Report-Only` warnings that mention `connect-src 'none'` or block same-origin frontend assets, inspect the live Cloudflare response headers first. The checked-in nginx config already serves an enforcing same-origin CSP, so a stricter report-only policy on the public hostname usually means Cloudflare or another edge layer is injecting conflicting headers. The repo intentionally still allows inline styles on frontend routes because `keycloak-js` uses hidden iframes with inline `display:none` styling for silent SSO and login-session checks.
11. Keep `STUDYVAULT_AUTH_NAV_RATE` and `STUDYVAULT_AUTH_NAV_BURST` high enough for normal Keycloak account-console redirects on the public hostname. Over-throttling `/realms/studyvault/protocol/openid-connect/auth` can surface as repeated redirects followed by `429 Too Many Requests` when users open `Manage Account` or `Change Password`.

Local Docker Compose validation does not require a Cloudflare account or any real DNS records.

## Password-Protected CI/CD Dashboard on Cloudflare Pages

StudyVault also uses Cloudflare Pages as a professor-facing CD surface for a sanitized GitHub Actions summary. This dashboard is intentionally separate from the application stack. It shows only the latest branch run for `testing` or `main`, and it must not expose raw logs, stack traces, internal hostnames, service URLs, or any secret-bearing environment values.

Repository-side requirements:

1. Create one Cloudflare Pages project for the dashboard.
2. Add these GitHub repository secrets so `.github/workflows/studyvault-ci.yml` can deploy directly:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_PROJECT_NAME`
3. Keep the repo-root `cd-dashboard/` directory in the same repository. The workflow uploads per-job sanitized summary artifacts, renders `cd-dashboard/index.html` from those summaries, and then uploads that directory directly to Pages with `wrangler pages deploy`.
4. The final deploy job does not perform a fresh repository checkout. It downloads a packaged `cd-dashboard` artifact plus the sanitized summary artifacts, renders locally from those downloaded inputs, and then deploys the extracted dashboard directory.

Cloudflare-side requirements:

1. In the Pages project, set `BASIC_USER` and `BASIC_PASS` in both the Production and Preview environments.
2. The Basic Auth gate is enforced by `cd-dashboard/functions/_middleware.js`. If `BASIC_PASS` is missing, the middleware deliberately returns HTTP `500` instead of serving an unprotected dashboard.

Branch behavior:

1. A `push` to `main` publishes the latest production dashboard.
2. A `push` to `testing` publishes the latest preview dashboard for the `testing` branch.
3. Pull requests do not deploy the dashboard.

The workflow now uses the Wrangler CLI directly instead of `cloudflare/pages-action`. That keeps the deployment path on reviewed direct tool invocations and avoids the deprecated Wrangler v2 dependency chain pulled in by the older GitHub Action.

The dashboard now shows step-level status, pytest totals, Playwright E2E titles, and sanitized Trivy counts per image. The dashboard never exposes raw failure text, stack traces, container logs, or CVE/package details.

## Custom Subdomain for the Dashboard

The professor-facing dashboard can live on a custom subdomain such as `tests.example.com`.

If the parent zone is already on Cloudflare:

1. Open the Pages project.
2. Go to `Custom domains`.
3. Add the desired subdomain, for example `tests.example.com`.
4. Let Cloudflare create and manage the DNS record.

If DNS is hosted elsewhere:

1. Add the custom subdomain in the Pages project first.
2. Create a `CNAME` record at your DNS provider that points the chosen subdomain to `<project>.pages.dev`.

If you want the custom subdomain to follow a preview branch such as `testing`, point the DNS record at the branch alias target, for example `testing.<project>.pages.dev`, after the branch has at least one successful preview deployment.

Keep the `*.pages.dev` URL active as a fallback even after the custom subdomain is added. Both addresses will still run through the same Pages Functions Basic Auth middleware.

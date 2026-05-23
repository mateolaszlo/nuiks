# Cloudflare CD Dashboard for Sanitized CI Results

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds.

This document is maintained in accordance with `.AGENTS/PLANS.md` from the repository root.

## Purpose / Big Picture

After this change, a professor can visit a password-protected Cloudflare Pages site and see the latest sanitized StudyVault CI summary without gaining access to raw GitHub Actions logs, internal service endpoints, or secret-bearing environment details. A push to `testing` updates the preview deployment, and a push to `main` updates the production deployment. A newcomer can prove it works by reading the workflow, rendering the dashboard locally with mocked summary artifacts, and verifying that the generated HTML contains only the approved metadata, step statuses, pytest totals, Playwright test titles, and Trivy severity counts.

## Progress

- [x] (2026-05-22 09:40Z) Inspected the current GitHub Actions workflow, the existing security policy text, the Cloudflare docs in `StudyVault/docs/`, and the smoke tests that already validate workflow contracts.
- [x] (2026-05-22 09:55Z) Added the repo-root `cd-dashboard/` app with a Cloudflare Pages Basic Auth middleware and a checked-in renderer that generates sanitized latest-run HTML.
- [x] (2026-05-22 10:10Z) Extended `.github/workflows/studyvault-ci.yml` so push runs on `testing` and `main` publish the latest sanitized summary to Cloudflare Pages even when CI gates fail, while still failing the workflow overall when required gates fail.
- [x] (2026-05-22 10:18Z) Updated the security and Cloudflare docs to record the reviewed dashboard deployment path and the required GitHub and Cloudflare credentials.
- [x] (2026-05-22 10:32Z) Ran targeted smoke coverage, local dashboard-render validation, `python3 -m py_compile`, and `git diff --check`.
- [x] (2026-05-22 13:05Z) Replaced the deprecated `cloudflare/pages-action@v1` step with a direct `wrangler pages deploy` invocation and documented optional custom-subdomain setup while keeping `*.pages.dev` as a fallback.
- [x] (2026-05-23 11:40Z) Expanded the dashboard pipeline to publish sanitized per-job step summaries, pytest totals, Playwright test titles, and Trivy severity counts via artifact-backed renderer inputs.
- [x] (2026-05-23 12:35Z) Removed the final-job repository checkout and switched `dashboard-deploy` to a fully artifact-backed source plus summary flow after a GitHub checkout authentication failure.

## Surprises & Discoveries

- Observation: the original `dashboard-deploy` path worked, but it pulled in deprecated Wrangler v2 and Miniflare v2 packages through `cloudflare/pages-action@v1`, producing noisy warnings in every deployment.
  Evidence: the GitHub Actions log showed `wrangler@2.21.3` plus multiple `Miniflare v2 is no longer supported` deprecation warnings even though the deployment succeeded.

- Observation: the existing `full-test` job dumped Compose logs only through `if: failure()`, which would stop working once critical steps were switched to `continue-on-error: true`.
  Evidence: `failure()` only triggers when the job is in a failed state, so step-level failures that are tolerated temporarily for dashboard generation would no longer trigger the existing dump steps.

## Decision Log

- Decision: keep the dashboard in the current repository under the repo-root `cd-dashboard/` directory instead of using a generated deployment branch.
  Rationale: the user only wants the latest deployment, so a direct-upload Pages deployment from the workflow is simpler and avoids a second branch that would exist only to store generated artifacts.
  Date/Author: 2026-05-22 / Codex

- Decision: use a checked-in Python renderer instead of generating the HTML inline in a shell heredoc inside the workflow.
  Rationale: a small renderer is easier to test locally, easier to sanitize deliberately, and keeps the workflow readable while preserving one deterministic output path.
  Date/Author: 2026-05-22 / Codex

- Decision: replace `cloudflare/pages-action@v1` with a direct `wrangler pages deploy` invocation in GitHub Actions.
  Rationale: the direct Wrangler path is the officially documented CI flow for Direct Upload projects, keeps the workflow on first-party GitHub actions only, and avoids the deprecated Wrangler v2 dependency chain.
  Date/Author: 2026-05-22 / Codex

- Decision: keep any future custom dashboard subdomain additive rather than redirecting away from the default `*.pages.dev` URL.
  Rationale: the custom subdomain is the intended professor-facing entrypoint, but keeping the default Pages URL available is safer for setup, rollback, and debugging.
  Date/Author: 2026-05-22 / Codex

- Decision: move dashboard rendering from stage-status environment variables to uploaded sanitized summary artifacts.
  Rationale: the dashboard now needs step-level detail, pytest totals, Playwright test titles, and Trivy counts, which are easier to keep sanitized and branch-agnostic as small JSON artifacts passed into the final deploy job.
  Date/Author: 2026-05-23 / Codex

- Decision: remove `actions/checkout` from `dashboard-deploy` and package `cd-dashboard` as an artifact in an earlier job.
  Rationale: the final deploy job failed at GitHub checkout even though earlier jobs could fetch the repo, so the most reliable fix is to make the deploy job consume only downloaded artifacts.
  Date/Author: 2026-05-23 / Codex

## Outcomes & Retrospective

The dashboard feature now exists end to end in the repository. The workflow can render a sanitized latest-run page, deploy it to Cloudflare Pages on `testing` and `main`, and still fail the overall workflow when required CI gates fail. The deploy path now uses direct Wrangler CLI invocation instead of the deprecated Pages action, the rendered page includes per-job step statuses, pytest totals, Playwright E2E titles, and Trivy severity counts without exposing failure reasons, and the final deploy job is fully artifact-backed so it no longer depends on a fresh GitHub checkout. Validation completed with `PYTHONPATH=. .venv/bin/pytest -q tests/smoke/test_compose_assets.py -k "ci_workflow or cloudflare or dashboard"`, `python3 -m py_compile`, a local renderer run against mocked summary artifacts, and `git diff --check`. The remaining operational work is external to the repo: create the Cloudflare Pages project, configure the required GitHub secrets plus Pages environment variables, and optionally attach a custom subdomain.

## Context and Orientation

The workflow that drives StudyVault CI lives at `.github/workflows/studyvault-ci.yml` in the repository root. It already runs secret scanning, dependency scanning, image scanning, branch-specific pytest on `testing`, and fuller runtime validation on `main` and pull requests. The existing smoke coverage for workflow and Compose contracts lives in `StudyVault/tests/smoke/test_compose_assets.py`. The security policy text that currently describes the GitHub Actions trust model lives in `StudyVault/docs/security.md`. The Cloudflare-specific operational notes live in `StudyVault/docs/cloudflare.md`.

A Cloudflare Pages Function is a small serverless JavaScript file that Cloudflare runs before serving static content. In this repository, the new Pages Function will live at `cd-dashboard/functions/_middleware.js`. Its job is simple: read the `Authorization` header, compare the supplied username and password against `BASIC_USER` and `BASIC_PASS`, and reject all other requests with a `401` Basic Auth challenge.

The dashboard itself is intentionally static HTML. The workflow does not upload logs or JSON history. Instead, each CI job uploads one sanitized JSON summary artifact, and the final dashboard job renders one latest-run `index.html` file from those summaries.

## Plan of Work

First, create the repo-root `cd-dashboard/` directory. Add `functions/_middleware.js` for password protection, a placeholder `index.html`, `render_dashboard.py`, and a helper that builds sanitized per-job JSON summaries. The renderer must escape commit messages, avoid embedding any raw logs, and show a fixed job order so the dashboard remains stable across branches.

Second, update `.github/workflows/studyvault-ci.yml`. Expand the workflow path filters so edits under `cd-dashboard/` trigger the workflow. Keep the existing CI jobs, but add step `id`s, JUnit or JSON report outputs where needed, and `continue-on-error: true` around the stages whose outcomes need to be published. Each relevant job should upload one sanitized summary artifact, and `dashboard-deploy` should use `if: always()` plus `actions/download-artifact` so a failed CI gate still produces a sanitized deployment for professor review. The deploy job should render `cd-dashboard/index.html` from the downloaded summary directory and publish the `cd-dashboard` directory with `npx wrangler pages deploy`, passing the project name and branch name so `main` becomes production and `testing` becomes preview. The deploy command must also pass `--commit-dirty=true` because the workflow generates `index.html` during the run.

Third, update the docs and smoke tests together. `StudyVault/docs/security.md` must describe the workflow as first-party-actions-only again while explicitly allowing first-party artifact actions. `StudyVault/docs/cloudflare.md` must explain the dashboard setup, required GitHub secrets, required Pages environment variables, the Wrangler direct-upload deployment path, and the optional custom-subdomain setup while keeping `*.pages.dev` as a fallback. `StudyVault/tests/smoke/test_compose_assets.py` must assert that the middleware exists, the workflow includes the summary-artifact path plus required Cloudflare secrets, and the renderer stays sanitized.

## Concrete Steps

Work from the repository root unless a command says otherwise.

1. Run the targeted smoke tests:

    cd StudyVault
    PYTHONPATH=. .venv/bin/pytest -q tests/smoke/test_compose_assets.py -k "ci_workflow or cloudflare or dashboard"

2. Validate the renderer locally with mocked summary artifacts:

    cd /home/uporabnik/nuiks
    DASHBOARD_BRANCH=testing \
    DASHBOARD_WORKFLOW_NAME="StudyVault CI" \
    DASHBOARD_RUN_NUMBER=42 \
    DASHBOARD_DEPLOY_TIME="2026-05-22 10:00:00 UTC" \
    DASHBOARD_COMMIT_SHA=abc1234 \
    DASHBOARD_COMMIT_MESSAGE="Test render <unsafe>" \
    python3 cd-dashboard/render_dashboard.py --summary-dir /tmp/studyvault-dashboard-summaries --output /tmp/studyvault-dashboard.html

3. Confirm the generated HTML is sanitized and present:

    rg -n "unsafe|Secret scan|Dependency scan|Passed|Failed" /tmp/studyvault-dashboard.html

4. Run the standard whitespace check:

    git diff --check

## Validation and Acceptance

Acceptance is reached when the smoke tests pass, the local render command produces an HTML page with escaped commit text, step statuses, pytest totals, Playwright titles, and Trivy counts only, and the workflow clearly shows that `dashboard-deploy` runs only on `push` to `testing` or `main` while still using `if: always()`. On a real GitHub Actions run, the workflow should still fail overall when a required CI gate fails, but the Cloudflare Pages site should update with the latest sanitized result for the corresponding branch environment.

## Idempotence and Recovery

The renderer is idempotent: rerunning it simply overwrites the output HTML file with the current sanitized inputs. The workflow changes are safe to rerun because the dashboard deploy always replaces the latest branch deployment rather than appending to a Git history branch. If the Cloudflare credentials or Pages environment variables are missing, the workflow should fail in the deploy job or the middleware should return a configuration error instead of serving an unprotected page. Missing job summary artifacts degrade to `not run` cards instead of forcing the renderer to expose raw CI state.

## Artifacts and Notes

Important file set produced by this work:

    .github/workflows/studyvault-ci.yml
    cd-dashboard/build_job_summary.py
    cd-dashboard/functions/_middleware.js
    cd-dashboard/render_dashboard.py
    cd-dashboard/index.html
    StudyVault/docs/security.md
    StudyVault/docs/cloudflare.md
    StudyVault/tests/smoke/test_compose_assets.py

This plan was created during implementation because the repository instructions require an ExecPlan for significant workflow and deployment changes.

## Interfaces and Dependencies

The deploy job depends on GitHub Actions job results, direct Wrangler CLI invocation, and Cloudflare Pages environment variables. The required GitHub repository secrets are `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_PROJECT_NAME`. The required Cloudflare Pages environment variables are `BASIC_USER` and `BASIC_PASS` in both Production and Preview. The renderer interface is a command-line script at `cd-dashboard/render_dashboard.py` that accepts `--output <path>` and reads stage statuses from `STAGE_*` environment variables.

Change note: this ExecPlan was added because the new Cloudflare CD dashboard spans workflow policy, documentation, and deploy-time infrastructure behavior, which the repository instructions treat as a significant change.

Change note: this ExecPlan was updated after implementation validation to record the completed smoke-test, renderer, and whitespace-check results so a later contributor can restart from the validated repo state without re-deriving which checks already passed.

Change note: this ExecPlan was updated after the initial deployment revealed deprecation warnings from `cloudflare/pages-action@v1`, replacing the action with direct Wrangler CLI deployment and documenting the optional custom-subdomain path.

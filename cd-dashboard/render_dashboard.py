from __future__ import annotations

import argparse
import html
import json
import os
from pathlib import Path


JOB_ORDER = [
    ("secret_scan", "Secret scan"),
    ("dependency_scan", "Dependency scan"),
    ("image_scan", "Image scan"),
    ("pytest", "Pytest"),
    ("full_test", "Full test"),
]

STATUS_STYLE = {
    "passed": ("Passed", "status-pass"),
    "failed": ("Failed", "status-fail"),
    "skipped": ("Skipped", "status-skip"),
    "not_run": ("Not run", "status-mute"),
}


def _normalize_status(raw: str) -> str:
    value = (raw or "").strip().lower().replace("-", "_")
    if value in {"success", "passed"}:
        return "passed"
    if value in {"failure", "failed", "cancelled", "timed_out"}:
        return "failed"
    if value == "skipped":
        return "skipped"
    return "not_run"


def _load_summaries(summary_dir: Path) -> dict[str, dict]:
    summaries: dict[str, dict] = {}
    for path in sorted(summary_dir.rglob("summary.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        summaries[payload["job_key"]] = payload
    return summaries


def _render_step_rows(steps: list[dict[str, str]]) -> str:
    rows: list[str] = []
    for step in steps:
        status_key = _normalize_status(step["status"])
        status_text, status_class = STATUS_STYLE[status_key]
        rows.append(
            "      <li class=\"step-row\">"
            f"<span>{html.escape(step['label'])}</span>"
            f"<span class=\"status {status_class}\">{html.escape(status_text)}</span>"
            "</li>"
        )
    return "\n".join(rows)


def _render_pytest_summary(pytest_summary: dict | None) -> str:
    if not pytest_summary:
        return ""
    return (
        "      <div class=\"detail-panel\">"
        "        <h4>Pytest summary</h4>"
        "        <div class=\"metric-grid\">"
        f"          <span>Passed: <strong>{pytest_summary['passed']}</strong></span>"
        f"          <span>Failed: <strong>{pytest_summary['failed']}</strong></span>"
        f"          <span>Skipped: <strong>{pytest_summary['skipped']}</strong></span>"
        f"          <span>Errors: <strong>{pytest_summary['errors']}</strong></span>"
        "        </div>"
        "      </div>"
    )


def _render_playwright_summary(playwright_summary: dict | None) -> str:
    if not playwright_summary:
        return ""

    totals = playwright_summary["totals"]
    rows = []
    for test in playwright_summary["tests"]:
        status_key = _normalize_status(test["status"])
        status_text, status_class = STATUS_STYLE[status_key]
        rows.append(
            "          <li class=\"detail-row\">"
            f"<span>{html.escape(test['title'])}</span>"
            f"<span class=\"status {status_class}\">{html.escape(status_text)}</span>"
            "</li>"
        )

    return "\n".join(
        [
            "      <div class=\"detail-panel\">",
            "        <h4>Playwright E2E</h4>",
            "        <div class=\"metric-grid\">",
            f"          <span>Passed: <strong>{totals['passed']}</strong></span>",
            f"          <span>Failed: <strong>{totals['failed']}</strong></span>",
            f"          <span>Skipped: <strong>{totals['skipped']}</strong></span>",
            f"          <span>Total: <strong>{totals['total']}</strong></span>",
            "        </div>",
            "        <ul class=\"detail-list\">",
            *rows,
            "        </ul>",
            "      </div>",
        ]
    )


def _render_trivy_summary(trivy_summary: dict | None) -> str:
    if not trivy_summary:
        return ""
    rows = []
    for image in trivy_summary["images"]:
        status_key = _normalize_status(image["status"])
        status_text, status_class = STATUS_STYLE[status_key]
        rows.append(
            "          <li class=\"detail-row\">"
            f"<span>{html.escape(image['image'])} — HIGH {image['high_count']} / CRITICAL {image['critical_count']}</span>"
            f"<span class=\"status {status_class}\">{html.escape(status_text)}</span>"
            "</li>"
        )
    return "\n".join(
        [
            "      <div class=\"detail-panel\">",
            "        <h4>Trivy summary</h4>",
            "        <ul class=\"detail-list\">",
            *rows,
            "        </ul>",
            "      </div>",
        ]
    )


def _render_job_card(summary: dict) -> str:
    status_key = _normalize_status(summary.get("status", "not_run"))
    status_text, status_class = STATUS_STYLE[status_key]
    return "\n".join(
        [
            "      <section class=\"job-card\">",
            "        <div class=\"job-header\">",
            f"          <h3>{html.escape(summary['job_label'])}</h3>",
            f"          <span class=\"status {status_class}\">{html.escape(status_text)}</span>",
            "        </div>",
            "        <ul class=\"step-list\">",
            _render_step_rows(summary.get("steps", [])),
            "        </ul>",
            _render_pytest_summary(summary.get("pytest_summary")),
            _render_playwright_summary(summary.get("playwright_summary")),
            _render_trivy_summary(summary.get("trivy_summary")),
            "      </section>",
        ]
    )


def _render(output_path: Path, summary_dir: Path) -> None:
    branch = html.escape(os.environ.get("DASHBOARD_BRANCH", "unknown"))
    workflow_name = html.escape(os.environ.get("DASHBOARD_WORKFLOW_NAME", "StudyVault CI"))
    run_number = html.escape(os.environ.get("DASHBOARD_RUN_NUMBER", "unknown"))
    deploy_time = html.escape(os.environ.get("DASHBOARD_DEPLOY_TIME", "unknown"))
    commit_sha = html.escape(os.environ.get("DASHBOARD_COMMIT_SHA", "unknown"))
    commit_message = os.environ.get("DASHBOARD_COMMIT_MESSAGE", "").splitlines()[0].strip()
    if not commit_message:
        commit_message = "No commit message provided"
    commit_message = html.escape(commit_message[:160])
    loaded = _load_summaries(summary_dir)

    summaries = []
    for job_key, label in JOB_ORDER:
        summaries.append(
            loaded.get(
                job_key,
                {"job_key": job_key, "job_label": label, "status": "not_run", "steps": []},
            )
        )

    output_path.write_text(
        "\n".join(
            [
                "<!DOCTYPE html>",
                "<html lang=\"en\">",
                "<head>",
                "  <meta charset=\"utf-8\">",
                "  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
                "  <meta name=\"robots\" content=\"noindex, nofollow\">",
                "  <title>StudyVault CI/CD Dashboard</title>",
                "  <style>",
                "    :root { color-scheme: light; --bg: #f5f1e8; --card: #fffdf8; --ink: #1e2a2f; --muted: #6d7479; --line: #d8d0c2; --pass-bg: #d8f1de; --pass-ink: #1f6a35; --fail-bg: #f8d4d7; --fail-ink: #8c2431; --skip-bg: #e9ddbe; --skip-ink: #6b4c16; --mute-bg: #e8ecef; --mute-ink: #556069; }",
                "    * { box-sizing: border-box; }",
                "    body { margin: 0; min-height: 100vh; font-family: Georgia, 'Times New Roman', serif; background: radial-gradient(circle at top, #f7efe2 0%, var(--bg) 55%, #ece5d8 100%); color: var(--ink); }",
                "    main { width: min(820px, calc(100% - 32px)); margin: 40px auto; background: var(--card); border: 1px solid var(--line); border-radius: 22px; box-shadow: 0 20px 50px rgba(55, 47, 38, 0.12); overflow: hidden; }",
                "    .hero { padding: 28px 28px 20px; border-bottom: 1px solid var(--line); background: linear-gradient(135deg, rgba(171, 116, 46, 0.12), rgba(15, 79, 96, 0.10)); }",
                "    h1 { margin: 0 0 8px; font-size: clamp(2rem, 4vw, 2.7rem); line-height: 1.05; }",
                "    .subtitle { margin: 0; color: var(--muted); font-size: 0.98rem; }",
                "    .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; padding: 24px 28px 12px; }",
                "    .meta-card { padding: 14px 16px; border: 1px solid var(--line); border-radius: 16px; background: rgba(255, 255, 255, 0.75); }",
                "    .meta-card dt { margin: 0 0 6px; color: var(--muted); font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; }",
                "    .meta-card dd { margin: 0; font-size: 1rem; overflow-wrap: anywhere; }",
                "    .stages { padding: 8px 28px 28px; display: grid; gap: 18px; }",
                "    .stages h2 { margin: 8px 0 14px; font-size: 1.1rem; }",
                "    .job-card { border: 1px solid var(--line); border-radius: 18px; padding: 18px; background: rgba(255,255,255,0.72); }",
                "    .job-header { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 12px; }",
                "    .job-header h3 { margin: 0; font-size: 1.08rem; }",
                "    .step-list, .detail-list { list-style: none; margin: 0; padding: 0; }",
                "    .step-row, .detail-row { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line); }",
                "    .detail-panel { margin-top: 14px; padding-top: 8px; }",
                "    .detail-panel h4 { margin: 0 0 10px; font-size: 0.92rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }",
                "    .metric-grid { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 8px; color: var(--muted); font-size: 0.92rem; }",
                "    .status { display: inline-flex; align-items: center; justify-content: center; min-width: 92px; padding: 6px 12px; border-radius: 999px; font-size: 0.82rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }",
                "    .status-pass { background: var(--pass-bg); color: var(--pass-ink); }",
                "    .status-fail { background: var(--fail-bg); color: var(--fail-ink); }",
                "    .status-skip { background: var(--skip-bg); color: var(--skip-ink); }",
                "    .status-mute { background: var(--mute-bg); color: var(--mute-ink); }",
                "    footer { padding: 0 28px 28px; color: var(--muted); font-size: 0.88rem; line-height: 1.5; }",
                "    code { font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace; font-size: 0.92em; }",
                "  </style>",
                "</head>",
                "<body>",
                "  <main>",
                "    <section class=\"hero\">",
                "      <h1>StudyVault CI/CD Dashboard</h1>",
                "      <p class=\"subtitle\">Sanitized latest-run summary for professor review. Raw logs, internal endpoints, and secret-bearing values are intentionally excluded.</p>",
                "    </section>",
                "    <dl class=\"meta\">",
                f"      <div class=\"meta-card\"><dt>Branch</dt><dd>{branch}</dd></div>",
                f"      <div class=\"meta-card\"><dt>Workflow</dt><dd>{workflow_name} #{run_number}</dd></div>",
                f"      <div class=\"meta-card\"><dt>Deployed</dt><dd>{deploy_time}</dd></div>",
                f"      <div class=\"meta-card\"><dt>Commit</dt><dd><code>{commit_sha}</code></dd></div>",
                f"      <div class=\"meta-card\"><dt>Message</dt><dd>{commit_message}</dd></div>",
                "    </dl>",
                "    <section class=\"stages\">",
                "      <h2>Pipeline Stages</h2>",
                *[_render_job_card(summary) for summary in summaries],
                "    </section>",
                "    <footer>",
                "      This page is generated from sanitized GitHub Actions summaries only. It shows step and test status without publishing failure reasons, stack traces, service logs, or infrastructure addresses.",
                "    </footer>",
                "  </main>",
                "</body>",
                "</html>",
                "",
            ]
        ),
        encoding="utf-8",
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, help="Path to the generated dashboard HTML file.")
    parser.add_argument("--summary-dir", required=True, help="Directory containing sanitized job summary JSON files.")
    args = parser.parse_args()

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    _render(output_path, Path(args.summary_dir))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

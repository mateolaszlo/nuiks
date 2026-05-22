from __future__ import annotations

import argparse
import html
import os
from pathlib import Path


STAGE_ORDER = [
    ("secret_scan", "Secret scan"),
    ("dependency_scan", "Dependency scan"),
    ("image_scan", "Image scan"),
    ("pytest", "Pytest"),
    ("frontend_build", "Frontend build"),
    ("frontend_bundle_security", "Frontend bundle security"),
    ("compose_validation", "Compose validation"),
    ("runtime_smoke", "Runtime smoke"),
    ("playwright_e2e", "Playwright E2E"),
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


def _read_stage_status(stage_key: str) -> str:
    env_key = f"STAGE_{stage_key.upper()}"
    return _normalize_status(os.environ.get(env_key, "not_run"))


def _render_stage_rows() -> str:
    rows: list[str] = []
    for stage_key, label in STAGE_ORDER:
        status_key = _read_stage_status(stage_key)
        status_text, status_class = STATUS_STYLE[status_key]
        rows.append(
            "      <li class=\"stage-row\">"
            f"<span>{html.escape(label)}</span>"
            f"<span class=\"status {status_class}\">{html.escape(status_text)}</span>"
            "</li>"
        )
    return "\n".join(rows)


def _render(output_path: Path) -> None:
    branch = html.escape(os.environ.get("DASHBOARD_BRANCH", "unknown"))
    workflow_name = html.escape(os.environ.get("DASHBOARD_WORKFLOW_NAME", "StudyVault CI"))
    run_number = html.escape(os.environ.get("DASHBOARD_RUN_NUMBER", "unknown"))
    deploy_time = html.escape(os.environ.get("DASHBOARD_DEPLOY_TIME", "unknown"))
    commit_sha = html.escape(os.environ.get("DASHBOARD_COMMIT_SHA", "unknown"))
    commit_message = os.environ.get("DASHBOARD_COMMIT_MESSAGE", "").splitlines()[0].strip()
    if not commit_message:
        commit_message = "No commit message provided"
    commit_message = html.escape(commit_message[:160])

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
                "    .stages { padding: 8px 28px 28px; }",
                "    .stages h2 { margin: 8px 0 14px; font-size: 1.1rem; }",
                "    .stage-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }",
                "    .stage-row { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 14px 0; border-bottom: 1px solid var(--line); }",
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
                "      <ul class=\"stage-list\">",
                _render_stage_rows(),
                "      </ul>",
                "    </section>",
                "    <footer>",
                "      This page is generated from high-level GitHub Actions result states only. It does not publish raw test output, stack traces, service logs, or infrastructure addresses.",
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
    args = parser.parse_args()

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    _render(output_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

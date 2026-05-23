from __future__ import annotations

import argparse
import json
import xml.etree.ElementTree as ET
from pathlib import Path


FAIL_STATUSES = {"failure", "failed", "cancelled", "timed_out", "error"}
PASS_STATUSES = {"success", "passed"}
SKIP_STATUSES = {"skipped"}
MUTE_STATUSES = {"not_run", "not-run", "none", ""}


def normalize_status(raw: str | None) -> str:
    value = (raw or "").strip().lower().replace("-", "_")
    if value in PASS_STATUSES:
        return "passed"
    if value in FAIL_STATUSES:
        return "failed"
    if value in SKIP_STATUSES:
        return "skipped"
    return "not_run"


def parse_step(value: str) -> dict[str, str]:
    label, _, status = value.partition("=")
    return {"label": label.strip(), "status": normalize_status(status)}


def derive_job_status(steps: list[dict[str, str]]) -> str:
    statuses = [step["status"] for step in steps]
    if any(status == "failed" for status in statuses):
        return "failed"
    if any(status == "passed" for status in statuses):
        return "passed"
    if any(status == "skipped" for status in statuses):
        return "skipped"
    return "not_run"


def parse_junit_summary(path: Path | None) -> dict[str, int] | None:
    if path is None or not path.exists():
        return None

    root = ET.fromstring(path.read_text(encoding="utf-8"))
    suites = [root] if root.tag == "testsuite" else root.findall("testsuite")

    tests = failures = errors = skipped = 0
    for suite in suites:
        tests += int(suite.attrib.get("tests", "0"))
        failures += int(suite.attrib.get("failures", "0"))
        errors += int(suite.attrib.get("errors", "0"))
        skipped += int(suite.attrib.get("skipped", "0"))

    passed = max(tests - failures - errors - skipped, 0)
    return {
        "passed": passed,
        "failed": failures,
        "errors": errors,
        "skipped": skipped,
        "total": tests,
    }


def _playwright_test_status(test: dict) -> str:
    results = test.get("results", [])
    statuses = [normalize_status(result.get("status")) for result in results]
    if any(status == "failed" for status in statuses):
        return "failed"
    if any(status == "passed" for status in statuses):
        return "passed"
    if any(status == "skipped" for status in statuses):
        return "skipped"
    return "not_run"


def _collect_playwright_tests(node: dict, title_path: list[str], collected: list[dict[str, str]]) -> None:
    for suite in node.get("suites", []):
        next_path = title_path + ([suite["title"]] if suite.get("title") else [])
        _collect_playwright_tests(suite, next_path, collected)

    for spec in node.get("specs", []):
        spec_title = spec.get("title", "").strip()
        joined_title = " › ".join(part for part in [*title_path, spec_title] if part)
        for test in spec.get("tests", []):
            collected.append(
                {
                    "title": joined_title or test.get("title", "Unnamed test"),
                    "status": _playwright_test_status(test),
                }
            )


def parse_playwright_summary(path: Path | None) -> dict | None:
    if path is None or not path.exists():
        return None

    payload = json.loads(path.read_text(encoding="utf-8"))
    tests: list[dict[str, str]] = []
    _collect_playwright_tests(payload, [], tests)

    totals = {"passed": 0, "failed": 0, "skipped": 0, "not_run": 0}
    for test in tests:
        totals[test["status"]] = totals.get(test["status"], 0) + 1

    totals["total"] = len(tests)
    return {"totals": totals, "tests": tests}


def parse_trivy_summary(directory: Path | None) -> dict | None:
    if directory is None or not directory.exists():
        return None

    images: list[dict[str, int | str]] = []
    for path in sorted(directory.glob("*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        high_count = 0
        critical_count = 0
        for result in payload.get("Results", []):
            for vulnerability in result.get("Vulnerabilities", []) or []:
                severity = (vulnerability.get("Severity") or "").upper()
                if severity == "HIGH":
                    high_count += 1
                elif severity == "CRITICAL":
                    critical_count += 1

        images.append(
            {
                "image": path.stem,
                "status": "failed" if high_count or critical_count else "passed",
                "high_count": high_count,
                "critical_count": critical_count,
            }
        )

    return {"images": images}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--job-key", required=True)
    parser.add_argument("--job-label", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--step", action="append", default=[])
    parser.add_argument("--pytest-junit")
    parser.add_argument("--playwright-json")
    parser.add_argument("--trivy-dir")
    args = parser.parse_args()

    steps = [parse_step(value) for value in args.step]
    summary = {
        "job_key": args.job_key,
        "job_label": args.job_label,
        "status": derive_job_status(steps),
        "steps": steps,
    }

    pytest_summary = parse_junit_summary(Path(args.pytest_junit)) if args.pytest_junit else None
    if pytest_summary is not None:
        summary["pytest_summary"] = pytest_summary

    playwright_summary = parse_playwright_summary(Path(args.playwright_json)) if args.playwright_json else None
    if playwright_summary is not None:
        summary["playwright_summary"] = playwright_summary

    trivy_summary = parse_trivy_summary(Path(args.trivy_dir)) if args.trivy_dir else None
    if trivy_summary is not None:
        summary["trivy_summary"] = trivy_summary

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

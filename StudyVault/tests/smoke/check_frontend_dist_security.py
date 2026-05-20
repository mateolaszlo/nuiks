from __future__ import annotations

import sys
from pathlib import Path
from typing import Iterable


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DIST_ROOT = PROJECT_ROOT / "apps" / "frontend" / "dist"
ENV_EXAMPLE = PROJECT_ROOT / ".env.example"

SECRET_ENV_KEYS = [
    "KEYCLOAK_DB_PASSWORD",
    "KEYCLOAK_ADMIN_PASSWORD",
    "KC_BOOTSTRAP_ADMIN_PASSWORD",
    "STUDYVAULT_INTERNAL_TOKEN",
    "FILE_S3_SECRET_KEY",
    "CATALOG_DATABASE_URL",
    "SEARCH_MONGODB_URL",
    "ACTIVITY_MONGODB_URL",
]

FORBIDDEN_INTERNAL_HOSTS = [
    "catalog-service",
    "file-service",
    "search-service",
    "activity-service",
    "minio",
    "postgres",
    "mongodb",
]


def _read_env_values() -> dict[str, str]:
    values: dict[str, str] = {}
    for line in ENV_EXAMPLE.read_text().splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        values[key] = value
    return values


def _secret_example_values() -> list[str]:
    env_values = _read_env_values()
    values: list[str] = []
    for key in SECRET_ENV_KEYS:
        value = env_values.get(key)
        if value and not value.startswith("${") and len(value) >= 8:
            values.append(value)
    return values


def _has_any_marker(contents: str, markers: Iterable[str]) -> bool:
    return any(marker in contents for marker in markers)


def main() -> int:
    if not DIST_ROOT.exists():
        print("frontend dist scan failed: dist directory not found", file=sys.stderr)
        return 1

    bundle_paths = sorted([
        *DIST_ROOT.rglob("*.html"),
        *DIST_ROOT.rglob("*.js"),
    ])
    found_secret_env_name = False
    found_secret_example_value = False
    found_internal_hostname = False

    for path in bundle_paths:
        contents = path.read_text()
        found_secret_env_name = found_secret_env_name or _has_any_marker(contents, SECRET_ENV_KEYS)
        found_secret_example_value = found_secret_example_value or _has_any_marker(contents, _secret_example_values())
        found_internal_hostname = found_internal_hostname or _has_any_marker(contents, FORBIDDEN_INTERNAL_HOSTS)

    if found_secret_env_name or found_secret_example_value or found_internal_hostname:
        print("frontend dist scan failed: forbidden content detected", file=sys.stderr)
        return 1

    print("frontend dist scan passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

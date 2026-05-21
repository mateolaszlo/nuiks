from __future__ import annotations

import asyncio
import io
import json
import logging
from typing import Any

import pytest
from fastapi import HTTPException
import studyvault_backend_common.logging as logging_module

from tests.conftest import load_service_module


TEST_RSA_JWK = {
    "kid": "test-kid",
    "alg": "RS256",
    "kty": "RSA",
    "use": "sig",
    "n": "sXch4MtkCpaXVKfG3FjP4CJ6N39jHCzXrfADosFVJeFt3PcTJS3BM4tiTqcKoy0eZZ-j9RnBbTK1ZBOqVaki3P6KyHRxY_KSY3-b0JVpaz6RtWLpmjHtkobaN6D-kPfYZ7RUTpujISiFDUFxIr05o2N8S1Ry6j8TDIrS9KuX3sI5OGucs5cjox96D65gis6pZeRAEIJ5zsxFrqxbPjzvY4xXHzkwmo7aX6ixkmKuuNHYsYvwP82LPgAvFp8ZUBKbjDg7sWXBJgp7wa9u0edPFpKnz03Wx_wA0RduCMJLZ-HXXIQK5vCk1vZ1tcHTfb3e8DqRLVQjaxAg_P070nxsKw",
    "e": "AQAB",
}


class FakeJwksCache:
    async def get(self, jwks_url: str) -> dict[str, Any]:
        return {"keys": [TEST_RSA_JWK]}


def _get_route_dependency(service_name: str, path: str, method: str):
    module = load_service_module(service_name, module_name="app.api.routes")
    if service_name == "activity":
        router = module.build_public_router(object(), object())
    else:
        router = module.build_public_router(object())

    for route in router.routes:
        if getattr(route, "path", None) != path or method.upper() not in getattr(route, "methods", set()):
            continue
        for dependency in route.dependant.dependencies:
            if dependency.name == "user":
                return dependency.call
    raise AssertionError(f"missing auth dependency for {service_name} {method} {path}")


def _get_internal_token_dependency(service_name: str):
    module = load_service_module(service_name, module_name="app.api.routes")
    router = module.build_internal_router(object())
    for route in router.routes:
        if not str(getattr(route, "path", "")).startswith("/internal/"):
            continue
        if not route.dependant.dependencies:
            continue
        dependency = route.dependant.dependencies[0].call
        if dependency is not None:
            return dependency
    raise AssertionError(f"missing internal token dependency for {service_name}")


def _configure_wrong_audience_claims(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDYVAULT_AUTH_DISABLED", "false")
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )


def _capture_log_payloads(stream: io.StringIO) -> list[dict[str, Any]]:
    payloads: list[dict[str, Any]] = []
    for line in stream.getvalue().splitlines():
        if not line.strip():
            continue
        payload = json.loads(line)
        message = payload.get("message")
        if isinstance(message, str) and message.startswith("{"):
            try:
                payload.update(json.loads(message))
            except json.JSONDecodeError:
                pass
        payloads.append(payload)
    return payloads
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: {
            "sub": "user-1",
            "iss": "http://keycloak.test/realms/studyvault",
            "aud": "account",
            "azp": "account-console",
            "email": "demo@example.com",
            "preferred_username": "demo",
            "realm_access": {"roles": ["user"]},
        },
    )


@pytest.mark.parametrize(
    ("service_name", "path", "method"),
    [
        ("catalog", "/catalog/files", "GET"),
        ("search", "/search", "GET"),
        ("activity", "/activity/me", "GET"),
        ("file", "/files", "POST"),
    ],
)
def test_public_service_routes_reject_missing_bearer_tokens(
    monkeypatch: pytest.MonkeyPatch,
    service_name: str,
    path: str,
    method: str,
) -> None:
    monkeypatch.setenv("STUDYVAULT_AUTH_DISABLED", "false")
    dependency = _get_route_dependency(service_name, path, method)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=None))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "missing_bearer_token"


@pytest.mark.parametrize(
    ("service_name", "path", "method"),
    [
        ("catalog", "/catalog/files", "GET"),
        ("search", "/search", "GET"),
        ("activity", "/activity/me", "GET"),
        ("file", "/files", "POST"),
    ],
)
def test_public_service_routes_reject_wrong_audience_tokens(
    monkeypatch: pytest.MonkeyPatch,
    service_name: str,
    path: str,
    method: str,
) -> None:
    _configure_wrong_audience_claims(monkeypatch)
    dependency = _get_route_dependency(service_name, path, method)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "wrong-audience-token"})()))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "invalid_token"


@pytest.mark.parametrize("service_name", ["catalog", "search", "activity", "file"])
def test_internal_route_dependencies_reject_browser_bearer_only_requests(
    service_name: str,
) -> None:
    dependency = _get_internal_token_dependency(service_name)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(x_internal_token=None))

    assert exc.value.status_code == 403


@pytest.mark.parametrize("service_name", ["catalog", "search", "activity", "file"])
def test_internal_route_dependencies_reject_wrong_internal_tokens(
    service_name: str,
) -> None:
    service_labels = {
        "catalog": "catalog-service",
        "search": "search-service",
        "activity": "activity-service",
        "file": "file-service",
    }
    stream = io.StringIO()
    logging_module.configure_logging(service_labels[service_name])
    root_logger = logging.getLogger()
    assert root_logger.handlers
    root_logger.handlers[0].stream = stream
    dependency = _get_internal_token_dependency(service_name)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(x_internal_token="wrong-token"))

    assert exc.value.status_code == 403
    payloads = _capture_log_payloads(stream)
    rejection = next(payload for payload in payloads if payload.get("event_name") == "internal_token_rejected")
    assert rejection["event_category"] == "security"
    assert rejection["service_name"] == service_labels[service_name]
    assert rejection["status"] == "rejected"
    assert "wrong-token" not in stream.getvalue()


def test_admin_routes_require_bearer_token_before_role_checks(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDYVAULT_AUTH_DISABLED", "false")
    dependency = _get_route_dependency("activity", "/admin/users", "GET")

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=None))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "missing_bearer_token"

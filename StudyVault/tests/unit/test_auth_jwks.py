from __future__ import annotations

import asyncio
from time import time
from typing import Any

import pytest
from fastapi import Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient

from studyvault_backend_common.auth import (
    DEFAULT_PUBLIC_TOKEN_AUDIENCE,
    AuthSettings,
    _validate_standard_public_claims,
    build_auth_dependency,
    resolve_public_token_audience,
)
from studyvault_backend_common.models import STUDYVAULT_ADMIN_ROLE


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


def _valid_claims(**overrides: Any) -> dict[str, Any]:
    claims = {
        "sub": "user-1",
        "iss": "http://issuer.test/realms/studyvault",
        "aud": "studyvault-frontend",
        "azp": "studyvault-frontend",
        "email": "demo@example.com",
        "preferred_username": "demo",
        "realm_access": {"roles": ["user"]},
        "exp": int(time()) + 3600,
    }
    claims.update(overrides)
    return claims


def test_resolve_public_token_audience_prefers_explicit_setting() -> None:
    assert (
        resolve_public_token_audience("studyvault-api", fallback_client_id="studyvault-frontend")
        == "studyvault-api"
    )


def test_resolve_public_token_audience_falls_back_to_client_id() -> None:
    assert resolve_public_token_audience(None, fallback_client_id="studyvault-frontend") == "studyvault-frontend"


def test_resolve_public_token_audience_uses_default_when_nothing_is_configured() -> None:
    assert resolve_public_token_audience(None) == DEFAULT_PUBLIC_TOKEN_AUDIENCE


def test_auth_dependency_builds_user_from_valid_claims(monkeypatch: pytest.MonkeyPatch) -> None:
    decode_calls: dict[str, Any] = {}
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    
    def fake_decode(*args, **kwargs):
        decode_calls["kwargs"] = kwargs
        return _valid_claims()

    monkeypatch.setattr("studyvault_backend_common.auth.jwt.decode", fake_decode)

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    app = FastAPI()

    @app.get("/me")
    async def me(user=Depends(dependency)):
        return user.model_dump()

    with TestClient(app) as client:
        response = client.get("/me", headers={"authorization": "Bearer fake-token"})

    assert response.status_code == 200
    assert response.json()["subject"] == "user-1"
    assert response.json()["roles"] == ["user"]
    assert decode_calls["kwargs"]["algorithms"] == ["RS256"]
    assert decode_calls["kwargs"]["options"]["verify_aud"] is False
    assert decode_calls["kwargs"]["options"]["verify_iss"] is False


def test_auth_dependency_rejects_invalid_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )

    def raise_decode(*args, **kwargs):
        raise ValueError("bad token")

    monkeypatch.setattr("studyvault_backend_common.auth.jwt.decode", raise_decode)

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "bad-token"})()))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "invalid_token"


def test_auth_dependency_rejects_malformed_token_header(monkeypatch: pytest.MonkeyPatch) -> None:
    jwks_called = False
    decode_called = False

    class TrackingJwksCache:
        async def get(self, jwks_url: str) -> dict[str, Any]:
            nonlocal jwks_called
            jwks_called = True
            return {"keys": []}

    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: TrackingJwksCache())

    def raise_bad_header(token: str) -> dict[str, Any]:
        raise ValueError("bad header")

    monkeypatch.setattr("studyvault_backend_common.auth.jwt.get_unverified_header", raise_bad_header)

    def fake_decode(*args, **kwargs):
        nonlocal decode_called
        decode_called = True
        return {}

    monkeypatch.setattr("studyvault_backend_common.auth.jwt.decode", fake_decode)

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "bad-token"})()))

    assert exc.value.status_code == 401
    assert exc.value.detail == "Invalid token"
    assert getattr(exc.value, "code", None) == "invalid_token"
    assert jwks_called is False
    assert decode_called is False


def test_auth_dependency_rejects_token_missing_subject_claim(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(sub=None),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "missing-sub-token"})()))

    assert exc.value.status_code == 401
    assert exc.value.detail == "Invalid token"
    assert getattr(exc.value, "code", None) == "invalid_token"


def test_auth_dependency_rejects_unexpected_header_algorithm(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "HS256"},
    )

    decode_called = False

    def fake_decode(*args, **kwargs):
        nonlocal decode_called
        decode_called = True
        return {}

    monkeypatch.setattr("studyvault_backend_common.auth.jwt.decode", fake_decode)

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "bad-alg-token"})()))

    assert exc.value.status_code == 401
    assert exc.value.detail == "Invalid token"
    assert getattr(exc.value, "code", None) == "invalid_token"
    assert decode_called is False


def test_auth_dependency_rejects_missing_bearer_token() -> None:
    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=None))

    assert exc.value.status_code == 401
    assert exc.value.detail == "Missing bearer token"
    assert getattr(exc.value, "code", None) == "missing_bearer_token"


def test_auth_dependency_rejects_unknown_signing_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "unknown-kid", "alg": "RS256"},
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "bad-token"})()))

    assert exc.value.status_code == 401
    assert exc.value.detail == "Unknown signing key"
    assert getattr(exc.value, "code", None) == "unknown_signing_key"


def test_auth_dependency_preserves_admin_role(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(
            sub="admin-1",
            email="admin@example.com",
            preferred_username="admin",
            realm_access={"roles": ["user", STUDYVAULT_ADMIN_ROLE]},
        ),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    user = asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "admin-token"})()))

    assert user.roles == ["user", STUDYVAULT_ADMIN_ROLE]
    assert user.is_admin is True


def test_auth_dependency_binds_identity_context(monkeypatch: pytest.MonkeyPatch) -> None:
    bound_values: dict[str, str | None] = {}
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.bind_authenticated_user",
        lambda **kwargs: bound_values.update(kwargs),
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(sub="user-42"),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "demo-token"})()))

    assert bound_values["user_id"] == "user-42"
    assert bound_values["username"] == "demo"
    assert bound_values["email"] == "demo@example.com"


def test_auth_dependency_rejects_missing_audience_configuration_when_auth_enabled() -> None:
    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience=None,
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(RuntimeError) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "fake-token"})()))

    assert str(exc.value) == "JWT audience must be configured when auth is enabled"


def test_auth_dependency_accepts_token_with_matching_azp_when_audience_differs(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(
            sub="user-azp",
            aud="account",
            azp="studyvault-frontend",
            preferred_username="azp-user",
        ),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    user = asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "azp-token"})()))

    assert user.subject == "user-azp"
    assert user.username == "azp-user"


def test_auth_dependency_rejects_token_with_wrong_audience_and_azp(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(
            sub="user-bad",
            aud="account",
            azp="other-client",
            preferred_username="bad-user",
        ),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "wrong-aud-token"})()))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "invalid_token"


def test_auth_dependency_rejects_missing_exp_claim(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(exp=None),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "missing-exp-token"})()))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "invalid_token"


def test_auth_dependency_rejects_expired_token_claim(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(exp=int(time()) - 120),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "expired-token"})()))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "invalid_token"


def test_auth_dependency_rejects_future_nbf_claim(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(nbf=int(time()) + 120),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "future-nbf-token"})()))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "invalid_token"


def test_auth_dependency_rejects_future_iat_claim(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeJwksCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: _valid_claims(iat=int(time()) + 120),
    )

    dependency = build_auth_dependency(
        lambda: AuthSettings(
            issuer="http://issuer.test/realms/studyvault",
            jwks_url="http://issuer.test/certs",
            audience="studyvault-frontend",
            client_id="studyvault-frontend",
            auth_disabled=False,
        )
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dependency(credentials=type("Creds", (), {"credentials": "future-iat-token"})()))

    assert exc.value.status_code == 401
    assert getattr(exc.value, "code", None) == "invalid_token"


def test_standard_public_claim_validation_accepts_optional_nbf_and_iat_when_current() -> None:
    claims = _valid_claims(
        nbf=int(time()) - 30,
        iat=int(time()) - 30,
    )

    _validate_standard_public_claims(claims)

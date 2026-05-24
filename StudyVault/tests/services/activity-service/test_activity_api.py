from __future__ import annotations

from datetime import timezone, datetime

import pytest
from fastapi.testclient import TestClient

from studyvault_backend_common.models import (
    ActivityRecord,
    AdminAuditEvent,
    AdminErrorRecord,
    AdminServiceHealth,
    AdminUserSummary,
    FileRecord,
    ItemActivityEvent,
    STUDYVAULT_ADMIN_ROLE,
)
from tests.conftest import load_service_module


TEST_RSA_JWK = {
    "kid": "test-kid",
    "alg": "RS256",
    "kty": "RSA",
    "use": "sig",
    "n": "sXch4MtkCpaXVKfG3FjP4CJ6N39jHCzXrfADosFVJeFt3PcTJS3BM4tiTqcKoy0eZZ-j9RnBbTK1ZBOqVaki3P6KyHRxY_KSY3-b0JVpaz6RtWLpmjHtkobaN6D-kPfYZ7RUTpujISiFDUFxIr05o2N8S1Ry6j8TDIrS9KuX3sI5OGucs5cjox96D65gis6pZeRAEIJ5zsxFrqxbPjzvY4xXHzkwmo7aX6ixkmKuuNHYsYvwP82LPgAvFp8ZUBKbjDg7sWXBJgp7wa9u0edPFpKnz03Wx_wA0RduCMJLZ-HXXIQK5vCk1vZ1tcHTfb3e8DqRLVQjaxAg_P070nxsKw",
    "e": "AQAB",
}


def test_activity_returns_recent_events_for_user() -> None:
    module = load_service_module("activity")
    repository = module.InMemoryActivityRepository(
        seed=[
            ActivityRecord(owner_id="test-user", action="file_uploaded", file_id="a", filename="a.txt"),
            ActivityRecord(owner_id="other-user", action="file_uploaded", file_id="b", filename="b.txt"),
        ]
    )
    app = module.create_app(repository=repository)

    with TestClient(app) as client:
        response = client.get("/api/activity/me", headers={"authorization": "Bearer fake"})

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["owner_id"] == "test-user"


def test_activity_old_unversioned_public_path_returns_not_found() -> None:
    module = load_service_module("activity")
    repository = module.InMemoryActivityRepository()
    app = module.create_app(repository=repository)

    with TestClient(app) as client:
        response = client.get(
            "/api/activity/me",
            headers={"authorization": "Bearer fake", "x-test-raw-path": "true"},
        )

    assert response.status_code == 404


def test_activity_internal_route_accepts_generic_file_event() -> None:
    module = load_service_module("activity")
    repository = module.InMemoryActivityRepository()
    app = module.create_app(repository=repository)
    file_record = FileRecord.create(
        owner_id="test-user",
        filename="final.txt",
        mime_type="text/plain",
        size=12,
        tags=[],
    )

    with TestClient(app) as client:
        response = client.post(
            "/internal/activity/events",
            json=ItemActivityEvent.from_file(
                file_record,
                action="item_renamed",
                old_name="draft.txt",
                new_name=file_record.filename,
            ).model_dump(mode="json"),
            headers={"x-internal-token": "internal-test-token"},
        )

    assert response.status_code == 200
    assert response.json()["action"] == "item_renamed"
    assert response.json()["item_kind"] == "file"
    assert response.json()["item_id"] == file_record.file_id
    assert response.json()["item_name"] == "final.txt"
    assert response.json()["filename"] == "final.txt"
    assert response.json()["file_id"] == file_record.file_id
    assert response.json()["message"] == "Renamed draft.txt to final.txt"


def test_activity_internal_route_accepts_generic_folder_event() -> None:
    module = load_service_module("activity")
    repository = module.InMemoryActivityRepository()
    app = module.create_app(repository=repository)

    with TestClient(app) as client:
        response = client.post(
            "/internal/activity/events",
            json=ItemActivityEvent(
                action="folder_created",
                item_id="folder-123",
                item_kind="folder",
                item_name="Projects",
                owner_id="test-user",
            ).model_dump(mode="json"),
            headers={"x-internal-token": "internal-test-token"},
        )

    assert response.status_code == 200
    assert response.json()["action"] == "folder_created"
    assert response.json()["item_kind"] == "folder"
    assert response.json()["item_id"] == "folder-123"
    assert response.json()["item_name"] == "Projects"
    assert response.json()["file_id"] is None
    assert response.json()["filename"] is None
    assert response.json()["message"] == "Created folder Projects"


@pytest.mark.parametrize(
    ("action", "expected_message"),
    [
        ("item_moved", "Moved notes.txt"),
        ("item_trashed", "Moved notes.txt to trash"),
        ("item_restored", "Restored notes.txt"),
    ],
)
def test_activity_message_mapping_for_generic_item_actions(action: str, expected_message: str) -> None:
    module = load_service_module("activity")
    repository = module.InMemoryActivityRepository()
    app = module.create_app(repository=repository)
    file_record = FileRecord.create(
        owner_id="test-user",
        filename="notes.txt",
        mime_type="text/plain",
        size=12,
        tags=[],
    )

    with TestClient(app) as client:
        response = client.post(
            "/internal/activity/events",
            json=ItemActivityEvent.from_file(file_record, action=action).model_dump(mode="json"),
            headers={"x-internal-token": "internal-test-token"},
        )

    assert response.status_code == 200
    assert response.json()["message"] == expected_message


def test_admin_routes_require_admin_role(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KEYCLOAK_AUTH_SYNC_ENABLED", "false")
    module = load_service_module("activity")
    app = module.create_app(
        repository=module.InMemoryActivityRepository(),
        keycloak_client=module.InMemoryKeycloakAdminGateway(),
        audit_client=module.InMemoryAuditLogGateway(),
        health_client=module.InMemoryServiceHealthGateway(),
    )

    with TestClient(app) as client:
        response = client.get("/api/admin/users", headers={"authorization": "Bearer fake"})

    assert response.status_code == 403
    assert response.json()["detail"] == "Admin access required"
    assert response.json()["code"] == "admin_access_required"
    assert response.json()["category"] == "permission"


def test_admin_routes_return_users_audit_and_health(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDYVAULT_AUTH_DISABLED", "false")
    monkeypatch.setenv("KEYCLOAK_AUTH_SYNC_ENABLED", "false")

    class FakeCache:
        async def get(self, _: str):
            return {"keys": [TEST_RSA_JWK]}

    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: {
            "sub": "admin-user",
            "iss": "http://keycloak.test/realms/studyvault",
            "aud": "studyvault-frontend",
            "azp": "studyvault-frontend",
            "email": "admin@example.com",
            "preferred_username": "admin",
            "realm_access": {"roles": ["user", STUDYVAULT_ADMIN_ROLE]},
            "exp": int(datetime.now(timezone.utc).timestamp()) + 3600,
        },
    )

    module = load_service_module("activity")
    admin_user = AdminUserSummary(
        user_id="user-1",
        username="demo",
        email="demo@example.com",
        enabled=True,
        roles=["user"],
        created_at=datetime.now(timezone.utc),
    )
    admin_event = AdminAuditEvent(
        event_id="audit-1",
        event_type="file_upload_succeeded",
        category="file",
        actor_user_id="user-1",
        actor_username="demo",
        target_user_id="user-1",
        target_username="demo",
        filename="notes.txt",
        message="file upload succeeded",
        created_at=datetime.now(timezone.utc),
    )
    app = module.create_app(
        repository=module.InMemoryActivityRepository(),
        keycloak_client=module.InMemoryKeycloakAdminGateway(users=[admin_user], auth_events=[admin_event]),
        audit_client=module.InMemoryAuditLogGateway(
            audit_events=[admin_event],
            errors=[
                AdminErrorRecord(
                    event_id="error-1",
                    service="file-service",
                    message="Upload failed",
                    created_at=datetime.now(timezone.utc),
                )
            ],
            counts={"uploads": 3, "downloads": 2, "searches": 4, "errors": 1},
        ),
        health_client=module.InMemoryServiceHealthGateway(
            services=[AdminServiceHealth(service="file-service", status="healthy", detail="ok")]
        ),
    )

    with TestClient(app) as client:
        users_response = client.get("/api/admin/users", headers={"authorization": "Bearer admin-token"})
        health_response = client.get("/api/admin/health", headers={"authorization": "Bearer admin-token"})
        audit_response = client.get("/api/admin/audit?limit=2", headers={"authorization": "Bearer admin-token"})
        errors_response = client.get("/api/admin/errors?limit=1", headers={"authorization": "Bearer admin-token"})
        disable_response = client.post(
            "/api/admin/users/user-1/disable",
            headers={"authorization": "Bearer admin-token"},
        )
        reset_response = client.post(
            "/api/admin/users/user-1/reset-password",
            headers={"authorization": "Bearer admin-token"},
        )

    assert users_response.status_code == 200
    assert users_response.json()[0]["username"] == "demo"
    assert health_response.status_code == 200
    assert health_response.json()["recent_uploads"] == 3
    assert audit_response.status_code == 200
    assert audit_response.json()[0]["event_type"] == "file_upload_succeeded"
    assert errors_response.status_code == 200
    assert errors_response.json()[0]["event_id"] == "error-1"
    assert disable_response.status_code == 200
    assert disable_response.json()["enabled"] is False
    assert reset_response.status_code == 200
    assert reset_response.json()["temporary_password"] == "sv-test-reset"


def test_admin_registration_sync_route_is_registered() -> None:
    module = load_service_module("activity")
    app = module.create_app(
        repository=module.InMemoryActivityRepository(),
        keycloak_client=module.InMemoryKeycloakAdminGateway(),
        audit_client=module.InMemoryAuditLogGateway(),
        health_client=module.InMemoryServiceHealthGateway(),
    )

    route = next(
        route
        for route in app.routes
        if getattr(route, "path", "") == "/api/v1/admin/registration/sync"
    )

    assert "POST" in route.methods


def test_admin_audit_rejects_limit_above_max(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDYVAULT_AUTH_DISABLED", "false")

    class FakeCache:
        async def get(self, _: str):
            return {"keys": [TEST_RSA_JWK]}

    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: {
            "sub": "admin-user",
            "iss": "http://keycloak.test/realms/studyvault",
            "aud": "studyvault-frontend",
            "azp": "studyvault-frontend",
            "email": "admin@example.com",
            "preferred_username": "admin",
            "realm_access": {"roles": ["user", STUDYVAULT_ADMIN_ROLE]},
            "exp": int(datetime.now(timezone.utc).timestamp()) + 3600,
        },
    )

    module = load_service_module("activity")
    app = module.create_app(
        repository=module.InMemoryActivityRepository(),
        keycloak_client=module.InMemoryKeycloakAdminGateway(),
        audit_client=module.InMemoryAuditLogGateway(),
        health_client=module.InMemoryServiceHealthGateway(),
    )

    with TestClient(app) as client:
        response = client.get("/api/admin/audit?limit=201", headers={"authorization": "Bearer admin-token"})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["query", "limit"]


def test_admin_errors_rejects_limit_below_one(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDYVAULT_AUTH_DISABLED", "false")

    class FakeCache:
        async def get(self, _: str):
            return {"keys": [TEST_RSA_JWK]}

    monkeypatch.setattr("studyvault_backend_common.auth.get_jwks_cache", lambda: FakeCache())
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.get_unverified_header",
        lambda token: {"kid": "test-kid", "alg": "RS256"},
    )
    monkeypatch.setattr(
        "studyvault_backend_common.auth.jwt.decode",
        lambda *args, **kwargs: {
            "sub": "admin-user",
            "iss": "http://keycloak.test/realms/studyvault",
            "aud": "studyvault-frontend",
            "azp": "studyvault-frontend",
            "email": "admin@example.com",
            "preferred_username": "admin",
            "realm_access": {"roles": ["user", STUDYVAULT_ADMIN_ROLE]},
            "exp": int(datetime.now(timezone.utc).timestamp()) + 3600,
        },
    )

    module = load_service_module("activity")
    app = module.create_app(
        repository=module.InMemoryActivityRepository(),
        keycloak_client=module.InMemoryKeycloakAdminGateway(),
        audit_client=module.InMemoryAuditLogGateway(),
        health_client=module.InMemoryServiceHealthGateway(),
    )

    with TestClient(app) as client:
        response = client.get("/api/admin/errors?limit=0", headers={"authorization": "Bearer admin-token"})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["query", "limit"]


def test_admin_registration_sync_route_is_registered() -> None:
    module = load_service_module("activity")
    app = module.create_app(
        repository=module.InMemoryActivityRepository(),
        keycloak_client=module.InMemoryKeycloakAdminGateway(),
        audit_client=module.InMemoryAuditLogGateway(),
        health_client=module.InMemoryServiceHealthGateway(),
    )

    version_mount = next(route for route in app.routes if getattr(route, "path", None) == "/api/v1")
    child_route = next(
        route
        for route in version_mount.app.routes
        if getattr(route, "path", None) == "/admin/registration/sync"
    )

    assert "POST" in child_route.methods

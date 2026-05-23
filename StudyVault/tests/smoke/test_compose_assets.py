from __future__ import annotations

import json
import os
import subprocess
import tempfile
import importlib.util
import re
from pathlib import Path

from studyvault_backend_common.versioning import derive_public_origin_and_hosts


def _normalize_saved_object_title(title: str) -> str:
    normalized = "".join(char.lower() if char.isalnum() else " " for char in title)
    parts = normalized.split()
    if parts and parts[-1].isdigit():
        parts = parts[:-1]
    return " ".join(parts)


def test_docker_compose_config_contains_required_services() -> None:
    project_root = Path(__file__).resolve().parents[2]
    compose_file = project_root / "infra" / "docker" / "compose" / "docker-compose.yml"

    result = subprocess.run(
        ["docker", "compose", "-f", str(compose_file), "config"],
        cwd=project_root,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    for service_name in [
        "frontend",
        "gateway",
        "keycloak",
        "file-service",
        "purge-worker",
        "storage-usage-worker",
        "catalog-service",
        "search-service",
        "activity-service",
        "postgres",
        "mongodb",
        "elasticsearch",
        "logstash",
        "kibana",
        "metricbeat",
        "keycloak-realm-render",
    ]:
        assert f"{service_name}:" in result.stdout
    assert "KC_DB: postgres" in result.stdout
    assert "KC_DB_URL_DATABASE: keycloak" in result.stdout
    assert "KC_DB_USERNAME: keycloak" in result.stdout
    assert "KC_DB_PASSWORD: keycloak" not in result.stdout
    assert "KEYCLOAK_DB_USER: keycloak" in result.stdout
    assert "KEYCLOAK_DB_PASSWORD: studyvault-keycloak-db-password-change-me" in result.stdout
    assert "/docker-entrypoint-initdb.d" in result.stdout
    assert "metricbeat.yml" in result.stdout
    assert "/usr/share/metricbeat/metricbeat.yml" in result.stdout
    assert "bootstrap_kibana.py" in result.stdout
    assert "/app/kibana" in result.stdout
    assert "render_studyvault_realm.sh" in result.stdout
    assert "studyvault-realm.template.json" in result.stdout
    assert "- /bin/sh" in result.stdout
    assert "start-dev" in result.stdout
    assert "keycloak-import-data" in result.stdout
    assert "CATALOG_INTERNAL_URL: http://catalog-service:8000" in result.stdout
    assert "SEARCH_INTERNAL_URL: http://search-service:8000" in result.stdout
    assert "ACTIVITY_INTERNAL_URL: http://activity-service:8000" in result.stdout
    assert "FILE_INTERNAL_URL: http://file-service:8000" in result.stdout
    assert "PURGE_RUN_MODE: loop" in result.stdout
    assert "PURGE_INTERVAL_SECONDS: \"3600\"" in result.stdout
    assert "ELASTICSEARCH_URL: http://elasticsearch:9200" in result.stdout
    assert "STORAGE_USAGE_RUN_MODE: loop" in result.stdout
    assert "STORAGE_USAGE_INTERVAL_SECONDS: \"3600\"" in result.stdout
    assert "STORAGE_USAGE_INDEX_PREFIX: studyvault-storage" in result.stdout
    assert "FILE_S3_ENDPOINT:" in result.stdout
    assert "FILE_S3_ACCESS_KEY:" in result.stdout
    assert "FILE_S3_SECRET_KEY:" in result.stdout
    assert "FILE_S3_BUCKET:" in result.stdout
    assert "FILE_S3_REGION: us-east-1" in result.stdout
    assert "KEYCLOAK_ADMIN_USERNAME: admin" in result.stdout
    assert "KEYCLOAK_ADMIN_PASSWORD: admin" in result.stdout
    assert "MAX_REGISTERED_USERS: \"20\"" in result.stdout
    assert "USER_STORAGE_QUOTA_BYTES: \"10737418240\"" in result.stdout
    assert "internal-demo-token" not in result.stdout


def test_docker_compose_local_minio_profile_exposes_optional_service() -> None:
    project_root = Path(__file__).resolve().parents[2]
    compose_file = project_root / "infra" / "docker" / "compose" / "docker-compose.yml"

    result = subprocess.run(
        ["docker", "compose", "--profile", "local-minio", "-f", str(compose_file), "config"],
        cwd=project_root,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assert "minio:" in result.stdout
    assert "profiles:" in result.stdout
    assert "- local-minio" in result.stdout
    assert "FILE_S3_ENDPOINT:" in result.stdout


def test_internal_service_urls_match_trusted_host_allowlist() -> None:
    _, allowed_hosts = derive_public_origin_and_hosts("http://localhost:8080/realms/studyvault")

    assert "catalog-service:8000" in allowed_hosts
    assert "search-service:8000" in allowed_hosts
    assert "activity-service:8000" in allowed_hosts
    assert "file-service:8000" in allowed_hosts
    assert "keycloak:8080" in allowed_hosts


def test_metricbeat_config_uses_reduced_sampling_and_metricsets() -> None:
    project_root = Path(__file__).resolve().parents[2]
    metricbeat_config = project_root / "infra" / "observability" / "metricbeat.yml"
    contents = metricbeat_config.read_text()

    assert contents.count("period: 1m") == 2
    assert "- process" not in contents
    assert "- process_summary" not in contents
    assert "- network" not in contents
    assert "- load" not in contents
    assert "- diskio" not in contents
    assert "- info" not in contents


def test_kibana_saved_object_bundle_exists() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bundle = project_root / "infra" / "kibana" / "studyvault-observability.ndjson"

    assert bundle.exists()
    objects = [json.loads(line) for line in bundle.read_text().splitlines() if line.strip()]
    dashboard_objects = [obj for obj in objects if obj.get("type") == "dashboard"]
    dashboard_ids = {obj["id"] for obj in dashboard_objects}
    dashboard_titles = {
        _normalize_saved_object_title(obj["attributes"]["title"])
        for obj in dashboard_objects
        if obj.get("attributes", {}).get("title")
    }

    assert all(obj.get("type") != "index-pattern" for obj in objects)
    assert len(dashboard_objects) >= 6
    assert len(dashboard_ids) == len(dashboard_objects)
    assert "studyvault upload pipeline" in dashboard_titles
    assert "studyvault ops overview" in dashboard_titles
    assert "studyvault admin and auth" in dashboard_titles


def test_kibana_saved_objects_match_pinned_importer_version() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bundle = project_root / "infra" / "kibana" / "studyvault-observability.ndjson"
    objects = [json.loads(line) for line in bundle.read_text().splitlines() if line.strip()]

    for obj in objects:
        if obj.get("type") not in {"search", "dashboard"}:
            continue
        if obj.get("type") == "search":
            assert obj.get("typeMigrationVersion") == "10.4.0"
        else:
            assert obj.get("typeMigrationVersion") == "10.2.0"


def test_kibana_saved_searches_bind_runtime_data_views() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bundle = project_root / "infra" / "kibana" / "studyvault-observability.ndjson"
    objects = [json.loads(line) for line in bundle.read_text().splitlines() if line.strip()]

    for obj in objects:
        if obj.get("type") != "search":
            continue
        search_source = json.loads(obj["attributes"]["kibanaSavedObjectMeta"]["searchSourceJSON"])
        assert search_source.get("indexRefName") == "kibanaSavedObjectMeta.searchSourceJSON.index"


def test_kibana_saved_object_bundle_references_runtime_storage_data_view() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bundle = project_root / "infra" / "kibana" / "studyvault-observability.ndjson"
    objects = [json.loads(line) for line in bundle.read_text().splitlines() if line.strip()]

    upload_dashboard = next(
        obj
        for obj in objects
        if obj.get("type") == "dashboard" and obj.get("attributes", {}).get("title") == "StudyVault Upload Pipeline"
    )
    index_pattern_refs = [ref["id"] for ref in upload_dashboard.get("references", []) if ref.get("type") == "index-pattern"]

    assert "studyvault-storage" in index_pattern_refs


def test_kibana_normalizer_script_declares_supported_runtime_data_views() -> None:
    project_root = Path(__file__).resolve().parents[2]
    normalizer_script = project_root / "infra" / "scripts" / "normalize_kibana_export.py"
    contents = normalizer_script.read_text()

    assert '"studyvault-logs-*": "studyvault-logs"' in contents
    assert '"metricbeat*": "metricbeat"' in contents
    assert '"studyvault-storage-*": "studyvault-storage"' in contents
    assert 'DROP_TYPES = {"config", "config-global", "index-pattern"}' in contents
    assert "exportedCount" in contents


def test_kibana_normalizer_rewrites_raw_export_into_repo_bundle_contract() -> None:
    project_root = Path(__file__).resolve().parents[2]
    script_path = project_root / "infra" / "scripts" / "normalize_kibana_export.py"
    raw_export = project_root / "infra" / "kibana" / "export.ndjson"

    spec = importlib.util.spec_from_file_location("normalize_kibana_export", script_path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    with tempfile.TemporaryDirectory() as temp_dir:
        normalized_output = Path(temp_dir) / "normalized.ndjson"
        count = module.normalize_export(raw_path=raw_export, output_path=normalized_output)
        objects = [json.loads(line) for line in normalized_output.read_text().splitlines() if line.strip()]

    assert count == len(objects)
    assert all(obj.get("type") in {"search", "dashboard"} for obj in objects)
    assert all(obj.get("type") != "index-pattern" for obj in objects)
    upload_dashboard = next(
        obj
        for obj in objects
        if obj.get("type") == "dashboard" and obj.get("attributes", {}).get("title") == "StudyVault Upload Pipeline"
    )
    assert "studyvault-storage" in [
        ref["id"] for ref in upload_dashboard.get("references", []) if ref.get("type") == "index-pattern"
    ]


def test_admin_auth_saved_searches_include_keycloak_auth_attempt_events() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bundle = project_root / "infra" / "kibana" / "studyvault-observability.ndjson"
    objects = [json.loads(line) for line in bundle.read_text().splitlines() if line.strip()]

    admin_search = next(
        obj
        for obj in objects
        if obj.get("type") == "search" and obj.get("attributes", {}).get("title") == "StudyVault Admin"
    )
    auth_search = next(
        obj
        for obj in objects
        if obj.get("type") == "search" and obj.get("attributes", {}).get("title") == "StudyVault Auth"
    )
    admin_search_source = json.loads(admin_search["attributes"]["kibanaSavedObjectMeta"]["searchSourceJSON"])
    auth_attributes = auth_search["attributes"]
    auth_search_source = json.loads(auth_attributes["kibanaSavedObjectMeta"]["searchSourceJSON"])

    assert "admin_password_reset" in admin_search_source["query"]["query"]
    for event_name in ["auth_login", "auth_login_failed", "auth_register", "auth_register_failed"]:
        assert event_name in auth_search_source["query"]["query"]
    assert "username" in auth_attributes["columns"]
    assert "error" in auth_attributes["columns"]
    assert "client_ip" in auth_attributes["columns"]


def test_kibana_dashboard_objects_use_supported_time_fields() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bundle = project_root / "infra" / "kibana" / "studyvault-observability.ndjson"
    objects = [json.loads(line) for line in bundle.read_text().splitlines() if line.strip()]

    for obj in objects:
        if obj.get("type") != "dashboard":
            continue
        attributes = obj.get("attributes", {})
        assert "timeRange" not in attributes
        assert attributes.get("timeFrom")
        assert attributes.get("timeTo")
        assert attributes.get("version") == 2


def test_keycloak_realm_template_renders_public_base_url() -> None:
    project_root = Path(__file__).resolve().parents[2]
    render_script = project_root / "infra" / "scripts" / "render_studyvault_realm.sh"
    template = project_root / "infra" / "keycloak" / "studyvault-realm.template.json"

    with tempfile.TemporaryDirectory() as temp_dir:
        output = Path(temp_dir) / "studyvault-realm.json"
        result = subprocess.run(
            ["sh", str(render_script), str(template), str(output)],
            cwd=project_root,
            capture_output=True,
            text=True,
            check=False,
            env={
                **os.environ,
                "STUDYVAULT_PUBLIC_BASE_URL": "https://studyvault.example.com",
                "MAX_REGISTERED_USERS": "20",
            },
        )

        assert result.returncode == 0, result.stderr
        contents = output.read_text()

    assert "https://studyvault.example.com/*" in contents
    assert '"studyvault.maxRegisteredUsers": "20"' in contents
    assert '"webOrigins": [' in contents
    assert '"protocolMapper": "oidc-audience-mapper"' in contents
    assert '"included.client.audience": "studyvault-frontend"' in contents
    assert "__STUDYVAULT_" not in contents


def test_keycloak_realm_enables_failed_auth_event_types() -> None:
    project_root = Path(__file__).resolve().parents[2]
    template = project_root / "infra" / "keycloak" / "studyvault-realm.template.json"
    contents = template.read_text()

    assert '"LOGIN"' in contents
    assert '"LOGIN_ERROR"' in contents
    assert '"REGISTER"' in contents
    assert '"REGISTER_ERROR"' in contents


def test_keycloak_seeded_users_keep_account_console_roles() -> None:
    project_root = Path(__file__).resolve().parents[2]
    template = project_root / "infra" / "keycloak" / "studyvault-realm.template.json"
    contents = template.read_text()

    assert '"clientRoles": {' in contents
    assert '"account": [' in contents
    assert '"manage-account"' in contents
    assert '"manage-account-links"' in contents
    assert '"view-profile"' in contents


def test_bootstrap_declares_float_metricbeat_docker_cpu_fields() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bootstrap_script = project_root / "infra" / "scripts" / "bootstrap_kibana.py"
    contents = bootstrap_script.read_text()

    for field_name in [
        '"usage": {"type": "float"}',
        '"pct": {"type": "float"}',
        "studyvault-metricbeat-overrides",
        "reset_metricbeat_data_streams",
    ]:
        assert field_name in contents


def test_bootstrap_validates_saved_object_importer_compatibility() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bootstrap_script = project_root / "infra" / "scripts" / "bootstrap_kibana.py"
    contents = bootstrap_script.read_text()

    assert 'KIBANA_VERSION = "8.15.3"' in contents
    assert 'MAX_SAVED_OBJECT_TYPE_MIGRATION_VERSION = "10.4.0"' in contents
    assert "validate_saved_object_compatibility(export_path)" in contents
    assert "must not include index-pattern objects" in contents
    assert "missing-indexRefName" in contents
    assert "missing-timeFrom" in contents
    assert "missing-timeTo" in contents
    assert ":timeRange" in contents
    assert "exportedCount" in contents


def test_bootstrap_declares_runtime_data_views() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bootstrap_script = project_root / "infra" / "scripts" / "bootstrap_kibana.py"
    contents = bootstrap_script.read_text()

    assert '"id": "studyvault-logs"' in contents
    assert '"title": "studyvault-logs-*"' in contents
    assert '"id": "metricbeat"' in contents
    assert '"title": "metricbeat*"' in contents
    assert '"id": "studyvault-storage"' in contents
    assert '"title": "studyvault-storage-*"' in contents


def test_logstash_promotes_emitted_event_timestamp_to_index_timestamp() -> None:
    project_root = Path(__file__).resolve().parents[2]
    contents = (project_root / "infra" / "observability" / "logstash.conf").read_text()

    assert 'match => ["event_timestamp", "ISO8601", "yyyy-MM-dd HH:mm:ss,SSS"]' in contents
    assert 'target => "@timestamp"' in contents
    assert 'replace => { "event_timestamp" => "%{@timestamp}" }' in contents


def test_bootstrap_declares_studyvault_log_field_mappings() -> None:
    project_root = Path(__file__).resolve().parents[2]
    bootstrap_script = project_root / "infra" / "scripts" / "bootstrap_kibana.py"
    contents = bootstrap_script.read_text()

    assert "STUDYVAULT_LOG_FIELD_MAPPINGS" in contents
    assert '"event_timestamp": {"type": "date"}' in contents
    assert '"location": {"type": "geo_point"}' in contents


def test_frontend_keycloak_uses_same_origin_default() -> None:
    project_root = Path(__file__).resolve().parents[2]
    auth_source = (project_root / "apps" / "frontend" / "src" / "auth" / "keycloak.ts").read_text()
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()

    assert 'window.location.origin' in auth_source
    assert "http://localhost:8080" not in auth_source
    assert "VITE_KEYCLOAK_URL" not in compose_contents


def test_internal_fanout_is_not_exposed_through_gateway() -> None:
    project_root = Path(__file__).resolve().parents[2]
    nginx_contents = (project_root / "infra" / "nginx" / "nginx.conf.template").read_text()
    downstream_contents = (project_root / "apps" / "file-service" / "app" / "services" / "downstream.py").read_text()
    config_contents = (project_root / "apps" / "file-service" / "app" / "core" / "config.py").read_text()

    assert "location /internal/files/" not in nginx_contents
    assert "location /internal/catalog/" not in nginx_contents
    assert "location /internal/search/" not in nginx_contents
    assert "location /internal/activity/" not in nginx_contents
    assert "base_url" not in downstream_contents
    assert "catalog_url" in downstream_contents
    assert "search_url" in downstream_contents
    assert "activity_url" in downstream_contents
    assert "STUDYVAULT_INTERNAL_BASE_URL" not in config_contents
    assert "CATALOG_INTERNAL_URL" in config_contents or "catalog_internal_url" in config_contents


def test_gateway_cloudflare_proxy_handling_preserves_https_scheme() -> None:
    project_root = Path(__file__).resolve().parents[2]
    nginx_contents = (project_root / "infra" / "nginx" / "nginx.conf.template").read_text()

    assert "map $http_cf_visitor $studyvault_cloudflare_proto" in nginx_contents
    assert '~*"https" https;' in nginx_contents
    assert 'map $http_x_forwarded_proto $studyvault_proxy_proto' in nginx_contents
    assert 'map "$studyvault_cloudflare_proto:$studyvault_proxy_proto" $studyvault_forwarded_proto' in nginx_contents
    assert "~^https: https;" in nginx_contents
    assert "~^:https$ https;" in nginx_contents
    assert "map $studyvault_forwarded_proto $studyvault_forwarded_port" in nginx_contents
    assert "https 443;" in nginx_contents
    assert "proxy_set_header X-Forwarded-Host $host;" in nginx_contents
    assert "proxy_set_header X-Forwarded-Port $studyvault_forwarded_port;" in nginx_contents


def test_logstash_preserves_request_observability_fields() -> None:
    project_root = Path(__file__).resolve().parents[2]
    contents = (project_root / "infra" / "observability" / "logstash.conf").read_text()

    for field_name in [
        "route_template",
        "client_ip",
        "client_ip_source",
        "forwarded_for",
        "user_agent",
        "request_outcome",
        "request_content_length",
        "response_content_length",
        'target => "client_geo"',
    ]:
        assert field_name in contents


def test_logstash_drops_local_gateway_probe_noise() -> None:
    project_root = Path(__file__).resolve().parents[2]
    contents = (project_root / "infra" / "observability" / "logstash.conf").read_text()

    assert '[service] == "gateway"' in contents
    assert '127\\.0\\.0\\.1' in contents
    assert '"Wget' in contents
    assert "drop {}" in contents


def test_gateway_cloudflare_real_ip_restore_is_configured() -> None:
    project_root = Path(__file__).resolve().parents[2]
    nginx_contents = (project_root / "infra" / "nginx" / "nginx.conf.template").read_text()
    realip_contents = (project_root / "infra" / "nginx" / "cloudflare-realip.conf").read_text()
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()

    assert "include /etc/nginx/cloudflare-realip.conf;" in nginx_contents
    assert "real_ip_header CF-Connecting-IP;" in nginx_contents
    assert "real_ip_recursive on;" in nginx_contents
    assert "set_real_ip_from 127.0.0.1;" in realip_contents
    assert "set_real_ip_from ::1;" in realip_contents
    assert "set_real_ip_from 173.245.48.0/20;" in realip_contents
    assert "set_real_ip_from 103.21.244.0/22;" in realip_contents
    assert "set_real_ip_from 2400:cb00::/32;" in realip_contents
    assert "set_real_ip_from 2a06:98c0::/29;" in realip_contents
    assert "/etc/nginx/cloudflare-realip.conf:ro" in compose_contents


def test_gateway_browser_security_headers_are_configured() -> None:
    project_root = Path(__file__).resolve().parents[2]
    nginx_contents = (project_root / "infra" / "nginx" / "nginx.conf.template").read_text()
    silent_sso_html = (project_root / "apps" / "frontend" / "public" / "silent-check-sso.html").read_text()
    silent_sso_script = (project_root / "apps" / "frontend" / "public" / "silent-check-sso.js").read_text()

    assert "server_tokens off;" in nginx_contents
    assert "map $request_uri $studyvault_csp_header {" in nginx_contents
    assert """default "default-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self'; frame-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'";""" in nginx_contents
    assert """~^/(realms|resources|js)/ "default-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self'; frame-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'";""" in nginx_contents
    assert "add_header Content-Security-Policy $studyvault_csp_header always;" in nginx_contents
    assert 'add_header Cross-Origin-Resource-Policy "same-origin" always;' in nginx_contents
    assert "base-uri 'self';" in nginx_contents
    assert "object-src 'none';" in nginx_contents
    assert "form-action 'self';" in nginx_contents
    assert "frame-ancestors 'self';" in nginx_contents
    assert "frame-src 'self';" in nginx_contents
    assert "img-src 'self' data:;" in nginx_contents
    assert "font-src 'self' data:;" in nginx_contents
    assert "connect-src 'self';" in nginx_contents
    assert "script-src 'self';" in nginx_contents
    assert "style-src 'self' 'unsafe-inline'" in nginx_contents
    assert "script-src 'self' 'unsafe-inline';" in nginx_contents
    assert "style-src 'self' 'unsafe-inline'" in nginx_contents
    assert 'add_header X-Content-Type-Options "nosniff" always;' in nginx_contents
    assert 'add_header X-Frame-Options "SAMEORIGIN" always;' in nginx_contents
    assert 'add_header Referrer-Policy "strict-origin-when-cross-origin" always;' in nginx_contents
    assert 'add_header Permissions-Policy "camera=(), geolocation=(), microphone=(), payment=(), usb=()" always;' in nginx_contents
    assert "map $studyvault_forwarded_proto $studyvault_hsts_header" in nginx_contents
    assert 'https "max-age=31536000; includeSubDomains";' in nginx_contents
    assert "add_header Strict-Transport-Security $studyvault_hsts_header always;" in nginx_contents
    admin_location = 'location ^~ /api/v1/admin/ {\n      limit_req zone=studyvault_admin_rate burst=${STUDYVAULT_ADMIN_BURST} nodelay;\n      add_header Cache-Control "no-store" always;'
    assert admin_location in nginx_contents
    assert '<script src="/silent-check-sso.js"></script>' in silent_sso_html
    assert "parent.postMessage(location.href, location.origin);" in silent_sso_script
    assert "parent.postMessage(location.href, location.origin);" not in silent_sso_html


def test_gateway_rate_limiting_is_configured_for_abuse_prone_routes() -> None:
    project_root = Path(__file__).resolve().parents[2]
    nginx_contents = (project_root / "infra" / "nginx" / "nginx.conf.template").read_text()
    render_script = (project_root / "infra" / "nginx" / "render-nginx.sh").read_text()
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()
    env_example = (project_root / ".env.example").read_text()
    security_doc = (project_root / "docs" / "security.md").read_text()
    deployment_doc = (project_root / "docs" / "deployment.md").read_text()

    assert "limit_req_zone $binary_remote_addr zone=studyvault_auth_rate:10m rate=${STUDYVAULT_AUTH_RATE};" in nginx_contents
    assert "limit_req_zone $binary_remote_addr zone=studyvault_auth_nav_rate:10m rate=${STUDYVAULT_AUTH_NAV_RATE};" in nginx_contents
    assert "limit_req_zone $binary_remote_addr zone=studyvault_upload_rate:10m rate=${STUDYVAULT_UPLOAD_RATE};" in nginx_contents
    assert "limit_req_zone $binary_remote_addr zone=studyvault_search_rate:10m rate=${STUDYVAULT_SEARCH_RATE};" in nginx_contents
    assert "limit_req_zone $binary_remote_addr zone=studyvault_admin_rate:10m rate=${STUDYVAULT_ADMIN_RATE};" in nginx_contents
    assert "log_format json_analytics" in nginx_contents
    assert "access_log /dev/stdout json_analytics;" in nginx_contents
    assert "limit_req_status 429;" in nginx_contents
    assert "location = /realms/studyvault/protocol/openid-connect/auth {" in nginx_contents
    assert "limit_req zone=studyvault_auth_nav_rate burst=${STUDYVAULT_AUTH_NAV_BURST} nodelay;" in nginx_contents
    assert "location = /realms/studyvault/protocol/openid-connect/token {" in nginx_contents
    assert "location ^~ /realms/studyvault/login-actions/ {" in nginx_contents
    assert "location ^~ /realms/studyvault/account/ {" in nginx_contents
    assert "location /realms/ {" in nginx_contents
    assert "location = /favicon.ico {" in nginx_contents
    assert "envsubst '${STUDYVAULT_AUTH_RATE} ${STUDYVAULT_AUTH_NAV_RATE} ${STUDYVAULT_UPLOAD_RATE} ${STUDYVAULT_SEARCH_RATE} ${STUDYVAULT_ADMIN_RATE}" in render_script
    assert "location /api/v1/files {" in nginx_contents
    assert "limit_req zone=studyvault_upload_rate burst=${STUDYVAULT_UPLOAD_BURST} nodelay;" in nginx_contents
    assert "location /api/v1/users/ {" in nginx_contents
    assert "location /api/v1/search {" in nginx_contents
    assert "limit_req zone=studyvault_search_rate burst=${STUDYVAULT_SEARCH_BURST} nodelay;" in nginx_contents
    assert "location ^~ /api/v1/admin/ {" in nginx_contents
    assert "limit_req zone=studyvault_admin_rate burst=${STUDYVAULT_ADMIN_BURST} nodelay;" in nginx_contents
    assert "command: [\"/bin/sh\", \"/app/render-nginx.sh\"]" in compose_contents
    assert "STUDYVAULT_ADMIN_RATE: ${STUDYVAULT_ADMIN_RATE:-120r/m}" in compose_contents
    assert "STUDYVAULT_ADMIN_BURST: ${STUDYVAULT_ADMIN_BURST:-30}" in compose_contents
    assert "STUDYVAULT_AUTH_RATE=360r/m" in env_example
    assert "STUDYVAULT_AUTH_BURST=90" in env_example
    assert "status_code: 429" in security_doc
    assert "status_code` `429" in deployment_doc
    assert "STUDYVAULT_AUTH_NAV_RATE=480r/m" in env_example
    assert "STUDYVAULT_AUTH_NAV_BURST=180" in env_example
    assert "STUDYVAULT_UPLOAD_RATE=50r/m" in env_example
    assert "STUDYVAULT_UPLOAD_BURST=50" in env_example
    assert "STUDYVAULT_SEARCH_RATE=80r/m" in env_example
    assert "STUDYVAULT_SEARCH_BURST=50" in env_example
    assert "STUDYVAULT_ADMIN_RATE=150r/m" in env_example
    assert "STUDYVAULT_ADMIN_BURST=50" in env_example


def test_example_env_defaults_host_bindings_to_local_only() -> None:
    project_root = Path(__file__).resolve().parents[2]
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()
    env_example = (project_root / ".env.example").read_text()
    readme = (project_root / "README.md").read_text()
    deployment_doc = (project_root / "docs" / "deployment.md").read_text()
    vite_config = (project_root / "apps" / "frontend" / "vite.config.ts").read_text()

    assert "STUDYVAULT_GATEWAY_BIND_ADDRESS=127.0.0.1" in env_example
    assert "STUDYVAULT_FRONTEND_ALLOWED_HOSTS=" in env_example
    assert "STUDYVAULT_ADMIN_BIND_ADDRESS=127.0.0.1" in env_example
    assert "STUDYVAULT_DB_BIND_ADDRESS=127.0.0.1" in env_example
    assert '"${STUDYVAULT_GATEWAY_BIND_ADDRESS:-0.0.0.0}:8080:80"' in compose_contents
    assert 'STUDYVAULT_PUBLIC_BASE_URL: ${STUDYVAULT_PUBLIC_BASE_URL:-http://localhost:8080}' in compose_contents
    assert 'STUDYVAULT_FRONTEND_ALLOWED_HOSTS: ${STUDYVAULT_FRONTEND_ALLOWED_HOSTS:-}' in compose_contents
    assert '"${STUDYVAULT_ADMIN_BIND_ADDRESS:-127.0.0.1}:8081:8080"' in compose_contents
    assert '"${STUDYVAULT_DB_BIND_ADDRESS:-127.0.0.1}:5432:5432"' in compose_contents
    assert '"${STUDYVAULT_DB_BIND_ADDRESS:-127.0.0.1}:27017:27017"' in compose_contents
    assert "studyvault.dev" not in vite_config
    assert "STUDYVAULT_PUBLIC_BASE_URL" in vite_config
    assert "STUDYVAULT_FRONTEND_ALLOWED_HOSTS" in vite_config
    assert "gateway, admin tooling, and database ports on `127.0.0.1`" in readme
    assert "STUDYVAULT_FRONTEND_ALLOWED_HOSTS" in readme
    assert "Keep `127.0.0.1` for the default local-only posture" in deployment_doc
    assert "Cloudflare Tunnel deployment" in readme
    assert "127.0.0.1:8080" in readme
    assert "Cloudflare Tunnel" in deployment_doc
    assert "cloudflared" in deployment_doc
    assert "preview.allowedHosts" in deployment_doc
    assert "sudo ufw deny 8080/tcp" in deployment_doc
    assert "service target: `http://127.0.0.1:8080`" in deployment_doc
    assert "not part of the intended public ingress path" in deployment_doc


def test_postgres_initdb_uses_env_driven_keycloak_db_credentials() -> None:
    project_root = Path(__file__).resolve().parents[2]
    init_script = project_root / "infra" / "postgres" / "initdb" / "01-create-keycloak-db.sh"
    contents = init_script.read_text()

    assert "KEYCLOAK_DB_USER" in contents
    assert "KEYCLOAK_DB_PASSWORD" in contents
    assert "PASSWORD 'keycloak'" not in contents


def test_security_doc_covers_local_env_secret_handling() -> None:
    project_root = Path(__file__).resolve().parents[2]
    security_doc = (project_root / "docs" / "security.md").read_text()
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()
    deployment_doc = (project_root / "docs" / "deployment.md").read_text()

    assert ".env.example" in security_doc
    assert ".env" in security_doc
    assert ".env.test" in security_doc
    assert "must not be passed to `docker compose --env-file`" in security_doc
    assert "must not be committed" in security_doc or "Do not commit" in security_doc
    assert "STUDYVAULT_INTERNAL_TOKEN" in security_doc
    assert "Safe local troubleshooting logs include request and event metadata" in security_doc
    assert "`Authorization`" in security_doc
    assert "`Cookie`" in security_doc
    assert "`Set-Cookie`" in security_doc
    assert "`X-Internal-Token`" in security_doc
    assert "database URLs or any credential-bearing connection strings" in security_doc
    assert "Kibana, Elasticsearch, and Logstash are local troubleshooting surfaces" in security_doc
    assert '"${STUDYVAULT_ADMIN_BIND_ADDRESS:-127.0.0.1}:5601:5601"' in compose_contents
    assert '"${STUDYVAULT_ADMIN_BIND_ADDRESS:-127.0.0.1}:9200:9200"' in compose_contents
    assert '"${STUDYVAULT_ADMIN_BIND_ADDRESS:-127.0.0.1}:12201:12201/udp"' in compose_contents
    assert "These observability endpoints are meant for local troubleshooting only." in deployment_doc
    assert "should not be made publicly reachable" in deployment_doc
    assert "Kibana, Elasticsearch, Logstash GELF, or MinIO helper ports" in deployment_doc


def test_compose_healthchecks_stay_container_local() -> None:
    project_root = Path(__file__).resolve().parents[2]
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()
    deployment_doc = (project_root / "docs" / "deployment.md").read_text()
    healthcheck_lines = [line.strip() for line in compose_contents.splitlines() if "test:" in line]

    assert "python -c \\\"import urllib.request; urllib.request.urlopen('http://127.0.0.1:4173/')\\\"" in compose_contents
    assert 'wget -q -O - http://127.0.0.1/' in compose_contents
    assert "pg_isready -U studyvault -d studyvault" in compose_contents
    assert "mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'" in compose_contents
    assert "curl -fsS http://127.0.0.1:9000/minio/health/live" in compose_contents
    assert "exec 3<>/dev/tcp/127.0.0.1/8080" in compose_contents
    assert 'Host: localhost' in compose_contents
    assert "urllib.request.urlopen('http://localhost:8000/health')" in compose_contents
    assert "curl -fsS http://127.0.0.1:9200/_cluster/health" in compose_contents
    assert "exec 3<>/dev/tcp/127.0.0.1/5000" in compose_contents
    assert "exec 3<>/dev/tcp/127.0.0.1/5601" in compose_contents
    assert "curl -fsS http://127.0.0.1:5066/" in compose_contents
    assert all("STUDYVAULT_PUBLIC_BASE_URL" not in line for line in healthcheck_lines)
    assert all("STUDYVAULT_GATEWAY_BIND_ADDRESS" not in line for line in healthcheck_lines)
    assert "studyvault.example.com" not in compose_contents
    assert "Compose health checks are intentionally container-local." in deployment_doc
    assert "does not require weakening public host validation" in deployment_doc


def test_ci_workflow_runs_gitleaks_before_heavier_jobs() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    workflow = (repo_root / ".github" / "workflows" / "studyvault-ci.yml").read_text()
    deployment_doc = (repo_root / "StudyVault" / "docs" / "deployment.md").read_text()
    security_doc = (repo_root / "StudyVault" / "docs" / "security.md").read_text()
    dependabot_config = (repo_root / ".github" / "dependabot.yml").read_text()

    assert "permissions:" in workflow
    assert "contents: read" in workflow
    assert "secret-scan:" in workflow
    assert "actions/checkout@v6" in workflow
    assert "actions/setup-python@v6" in workflow
    assert "actions/setup-node@v6" in workflow
    assert "actions/upload-artifact@v4" in workflow
    assert "actions/download-artifact@v4" in workflow
    assert "gitleaks/gitleaks-action" not in workflow
    assert "curl -sSL https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz" in workflow
    assert "--log-opts=\"$scan_range\"" in workflow
    assert 'if [ "$GITHUB_EVENT_NAME" = "pull_request" ]; then' in workflow
    assert "git rev-list --max-parents=0 HEAD" in workflow
    assert "fetch-depth: 0" in workflow
    assert "dependency-scan:" in workflow
    assert ".venv/bin/pip install pip-audit" in workflow
    assert ".venv/bin/pip-audit -r requirements.txt" in workflow
    assert "npm audit --omit=dev --audit-level=high" in workflow
    assert "image-scan:" in workflow
    assert "docker compose --profile local-minio --env-file .env.example" in workflow
    assert (
        "build frontend catalog-service search-service activity-service file-service purge-worker storage-usage-worker"
        in workflow
    )
    assert "compose-frontend compose-catalog-service compose-search-service compose-activity-service compose-file-service compose-purge-worker compose-storage-usage-worker" in workflow
    assert "config --images | grep -Fxq" in workflow
    assert 'docker compose --profile local-minio --env-file .env.example -f infra/docker/compose/docker-compose.yml images -q "$service"' not in workflow
    assert "aquasec/trivy:0.67.2" in workflow
    assert "image --scanners vuln --skip-version-check --severity HIGH,CRITICAL --ignore-unfixed" in workflow
    assert '--format json --output "/results/${image_name}.json"' in workflow
    assert "--trivy-dir \"$RUNNER_TEMP/dashboard-artifacts/image-scan/trivy\"" in workflow
    assert "needs:\n      - secret-scan\n      - dependency-scan\n      - image-scan" in workflow
    assert "--junitxml=\"$RUNNER_TEMP/dashboard-artifacts/pytest/pytest.xml\"" in workflow
    assert "--junitxml=\"$RUNNER_TEMP/dashboard-artifacts/full-test/pytest.xml\"" in workflow
    assert "PLAYWRIGHT_JSON_REPORT_PATH: ${{ runner.temp }}/dashboard-artifacts/full-test/playwright.json" in workflow
    assert "cd-dashboard/build_job_summary.py" in workflow
    assert "dashboard-summary-secret-scan" in workflow
    assert "dashboard-summary-dependency-scan" in workflow
    assert "dashboard-summary-image-scan" in workflow
    assert "dashboard-summary-pytest" in workflow
    assert "dashboard-summary-full-test" in workflow
    assert "dashboard-source" in workflow
    assert 'tar -czf "$RUNNER_TEMP/dashboard-source.tgz" cd-dashboard' in workflow
    assert "$RUNNER_TEMP/dashboard-artifacts/secret-scan/summary.json" in workflow
    assert "$RUNNER_TEMP/dashboard-artifacts/dependency-scan/summary.json" in workflow
    assert "$RUNNER_TEMP/dashboard-artifacts/image-scan/summary.json" in workflow
    assert "$RUNNER_TEMP/dashboard-artifacts/pytest/summary.json" in workflow
    assert "$RUNNER_TEMP/dashboard-artifacts/full-test/summary.json" in workflow
    assert "aquasecurity/trivy-action" not in workflow
    assert "github/codeql-action" not in workflow
    assert "uses: actions/" in workflow
    assert "npx --yes wrangler@4 pages deploy ." in workflow
    assert "Before any release or main-branch promotion, require both CI dependency scans and CI Docker image scans to pass." in deployment_doc
    assert "StudyVault treats `pip-audit`, `npm audit --omit=dev --audit-level=high`, and the Trivy scan of repo-built Compose images as mandatory release gates" in deployment_doc
    assert 'package-ecosystem: "github-actions"' in dependabot_config
    assert 'directory: "/"' in dependabot_config
    assert 'interval: "weekly"' in dependabot_config
    assert 'open-pull-requests-limit: 5' in dependabot_config
    assert "StudyVault CI uses only first-party GitHub-maintained actions" in security_doc
    assert "`actions/upload-artifact`" in security_doc
    assert "`actions/download-artifact`" in security_doc
    assert "Cloudflare Pages dashboard deployment still runs through a reviewed direct Wrangler CLI invocation" in security_doc
    assert "require an explicit review before introducing any third-party `uses:` action into the workflow" in security_doc


def test_ci_workflow_deploys_sanitized_cloudflare_dashboard_on_push_branches() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    workflow = (repo_root / ".github" / "workflows" / "studyvault-ci.yml").read_text()
    cloudflare_doc = (repo_root / "StudyVault" / "docs" / "cloudflare.md").read_text()

    assert '- "cd-dashboard/**"' in workflow
    assert "dashboard-deploy:" in workflow
    assert "if: always() && github.event_name == 'push' && (github.ref == 'refs/heads/testing' || github.ref == 'refs/heads/main')" in workflow
    assert "needs:\n      - secret-scan\n      - dependency-scan\n      - image-scan\n      - pytest\n      - full-test" in workflow
    dashboard_section = workflow.split("dashboard-deploy:", 1)[1]
    assert "actions/checkout@v6" not in dashboard_section
    assert "name: Download dashboard source" in dashboard_section
    assert "name: Extract dashboard source" in dashboard_section
    assert "name: Download dashboard summary artifacts" in dashboard_section
    assert "run: mkdir -p dashboard-summaries" in dashboard_section
    assert "name: Download secret-scan summary" in dashboard_section
    assert "name: Download dependency-scan summary" in dashboard_section
    assert "name: Download image-scan summary" in dashboard_section
    assert "name: Download pytest summary" in dashboard_section
    assert "name: Download full-test summary" in dashboard_section
    assert "name: dashboard-summary-secret-scan" in dashboard_section
    assert "name: dashboard-summary-dependency-scan" in dashboard_section
    assert "name: dashboard-summary-image-scan" in dashboard_section
    assert "name: dashboard-summary-pytest" in dashboard_section
    assert "name: dashboard-summary-full-test" in dashboard_section
    assert "path: dashboard-summaries/secret-scan" in dashboard_section
    assert "path: dashboard-summaries/dependency-scan" in dashboard_section
    assert "path: dashboard-summaries/image-scan" in dashboard_section
    assert "path: dashboard-summaries/pytest" in dashboard_section
    assert "path: dashboard-summaries/full-test" in dashboard_section
    assert "name: Upload dashboard source" in workflow
    assert "name: Package dashboard source" in workflow
    assert "name: dashboard-source" in workflow
    assert "tar -xzf dashboard-source/dashboard-source.tgz" in workflow
    assert "pattern: dashboard-summary-*" not in workflow
    assert "merge-multiple: true" not in workflow
    assert "--summary-dir dashboard-summaries --output cd-dashboard/index.html" in workflow
    assert "rglob(\"summary.json\")" in (repo_root / "cd-dashboard" / "render_dashboard.py").read_text()
    assert 'node-version: "20"' in workflow
    assert "CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}" in workflow
    assert "CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}" in workflow
    assert "CLOUDFLARE_PROJECT_NAME: ${{ secrets.CLOUDFLARE_PROJECT_NAME }}" in workflow
    assert 'working-directory: cd-dashboard' in workflow
    assert 'npx --yes wrangler@4 pages deploy .' in workflow
    assert '--project-name="${CLOUDFLARE_PROJECT_NAME}"' in workflow
    assert '--branch="${{ github.ref_name }}"' in workflow
    assert '--commit-dirty=true' in workflow
    assert "A `push` to `main` publishes the latest production dashboard." in cloudflare_doc
    assert "A `push` to `testing` publishes the latest preview dashboard for the `testing` branch." in cloudflare_doc
    assert "Pull requests do not deploy the dashboard." in cloudflare_doc
    assert "The workflow now uses the Wrangler CLI directly instead of `cloudflare/pages-action`." in cloudflare_doc
    assert "The final deploy job does not perform a fresh repository checkout." in cloudflare_doc
    assert "It downloads a packaged `cd-dashboard` artifact plus the sanitized summary artifacts" in cloudflare_doc
    assert "step-level status, pytest totals, Playwright E2E titles, and sanitized Trivy counts" in cloudflare_doc
    assert "The dashboard never exposes raw failure text, stack traces, container logs, or CVE/package details." in cloudflare_doc
    assert "The professor-facing dashboard can live on a custom subdomain such as `tests.example.com`." in cloudflare_doc
    assert "Keep the `*.pages.dev` URL active as a fallback" in cloudflare_doc


def test_cloudflare_dashboard_assets_and_renderer_stay_sanitized() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    dashboard_root = repo_root / "cd-dashboard"
    middleware = (dashboard_root / "functions" / "_middleware.js").read_text()
    renderer = (dashboard_root / "render_dashboard.py").read_text()
    summary_builder = (dashboard_root / "build_job_summary.py").read_text()

    assert "BASIC_USER" in middleware
    assert "BASIC_PASS" in middleware
    assert '"WWW-Authenticate"' in middleware
    assert "Authorization" in middleware
    assert "Raw logs" not in middleware
    assert "html.escape" in renderer
    assert "Sanitized latest-run summary" in renderer
    assert "step and test status without publishing failure reasons, stack traces, service logs, or infrastructure addresses" in renderer
    assert "--summary-dir" in renderer
    assert "parse_trivy_summary" in summary_builder
    assert "parse_playwright_summary" in summary_builder
    assert "parse_junit_summary" in summary_builder
    assert "GITHUB_TOKEN" not in renderer
    assert "docker compose" not in renderer
    assert "localhost:8080" not in renderer

    with tempfile.TemporaryDirectory() as temp_dir:
        output_path = Path(temp_dir) / "index.html"
        summary_dir = Path(temp_dir) / "summaries"
        summary_dir.mkdir()
        env = os.environ.copy()
        env.update(
            {
                "DASHBOARD_BRANCH": "testing",
                "DASHBOARD_WORKFLOW_NAME": "StudyVault CI",
                "DASHBOARD_RUN_NUMBER": "77",
                "DASHBOARD_DEPLOY_TIME": "2026-05-22 10:00:00 UTC",
                "DASHBOARD_COMMIT_SHA": "abc1234",
                "DASHBOARD_COMMIT_MESSAGE": "Sanitize <script>alert(1)</script>",
            }
        )

        summaries = {
            "secret-scan/summary.json": {
                "job_key": "secret_scan",
                "job_label": "Secret scan",
                "status": "passed",
                "steps": [
                    {"label": "actions/checkout@v6", "status": "passed"},
                    {"label": "Install gitleaks", "status": "passed"},
                    {"label": "Run gitleaks", "status": "passed"},
                ],
            },
            "dependency-scan/summary.json": {
                "job_key": "dependency_scan",
                "job_label": "Dependency scan",
                "status": "failed",
                "reason": "keep this hidden",
                "steps": [
                    {"label": "Run pip-audit", "status": "failed"},
                    {"label": "Run frontend dependency audit", "status": "passed"},
                ],
            },
            "image-scan/summary.json": {
                "job_key": "image_scan",
                "job_label": "Image scan",
                "status": "passed",
                "steps": [
                    {"label": "Build repo-owned images for scanning", "status": "passed"},
                    {"label": "Run Trivy image scan", "status": "passed"},
                ],
                "trivy_summary": {
                    "images": [
                        {"image": "compose-frontend", "status": "passed", "high_count": 0, "critical_count": 0},
                        {"image": "compose-file-service", "status": "failed", "high_count": 1, "critical_count": 0},
                    ]
                },
            },
            "pytest/summary.json": {
                "job_key": "pytest",
                "job_label": "Pytest",
                "status": "passed",
                "steps": [
                    {"label": "Run pytest", "status": "passed"},
                ],
                "pytest_summary": {"passed": 413, "failed": 0, "skipped": 2, "errors": 0, "total": 415},
            },
            "full-test/summary.json": {
                "job_key": "full_test",
                "job_label": "Full test",
                "status": "failed",
                "steps": [
                    {"label": "Run frontend E2E", "status": "failed"},
                    {"label": "Stop StudyVault stack", "status": "passed"},
                ],
                "pytest_summary": {"passed": 413, "failed": 0, "skipped": 2, "errors": 0, "total": 415},
                "playwright_summary": {
                    "totals": {"passed": 31, "failed": 1, "skipped": 0, "not_run": 0, "total": 32},
                    "tests": [
                        {"title": "authenticated drive workspace › refresh keeps the existing authenticated session", "status": "passed"},
                        {"title": "authenticated admin recovery › temporary password notice is shown once and can be dismissed", "status": "failed"},
                    ],
                },
            },
        }
        for filename, payload in summaries.items():
            destination = summary_dir / filename
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_text(json.dumps(payload), encoding="utf-8")

        result = subprocess.run(
            [
                "python3",
                str(dashboard_root / "render_dashboard.py"),
                "--summary-dir",
                str(summary_dir),
                "--output",
                str(output_path),
            ],
            cwd=repo_root,
            capture_output=True,
            text=True,
            env=env,
            check=False,
        )

        assert result.returncode == 0, result.stderr
        rendered = output_path.read_text()
        assert "&lt;script&gt;alert(1)&lt;/script&gt;" in rendered
        assert "<script>alert(1)</script>" not in rendered
        assert "Secret scan" in rendered
        assert "Dependency scan" in rendered
        assert "actions/checkout@v6" in rendered
        assert "Run gitleaks" in rendered
        assert "Pytest summary" in rendered
        assert "Passed: <strong>413</strong>" in rendered
        assert "Playwright E2E" in rendered
        assert "temporary password notice is shown once and can be dismissed" in rendered
        assert "compose-file-service" in rendered
        assert "HIGH 1 / CRITICAL 0" in rendered
        assert "Passed" in rendered
        assert "Failed" in rendered
        assert "keep this hidden" not in rendered
        assert "docker compose" not in rendered
        assert "http://localhost:8080" not in rendered


def test_frontend_runtime_image_is_static_non_node_runtime() -> None:
    project_root = Path(__file__).resolve().parents[2]
    dockerfile = (project_root / "apps" / "frontend" / "Dockerfile").read_text()
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()
    serve_dist = (project_root / "apps" / "frontend" / "serve_dist.py").read_text()

    assert "FROM node:20-alpine AS build" in dockerfile
    assert "FROM python:3.12-slim" in dockerfile
    assert "apt-get upgrade -y" in dockerfile
    assert 'useradd --system --uid "${APP_UID}" --gid "${APP_GID}"' in dockerfile
    assert "USER 10001:10001" in dockerfile
    assert "COPY --from=build --chown=${APP_UID}:${APP_GID} /app/dist /usr/share/nginx/html" in dockerfile
    assert "COPY --chown=${APP_UID}:${APP_GID} apps/frontend/serve_dist.py /app/serve_dist.py" in dockerfile
    assert "ENV PYTHONDONTWRITEBYTECODE=1" in dockerfile
    assert 'CMD ["npm", "run", "preview", "--", "--host", "0.0.0.0", "--port", "4173"]' not in dockerfile
    assert 'CMD ["python", "/app/serve_dist.py"]' in dockerfile
    assert "EXPOSE 4173" in dockerfile
    assert "ThreadingHTTPServer" in serve_dist
    assert 'PORT = int(os.environ.get("PORT", "4173"))' in serve_dist
    assert 'self.path = "/index.html"' in serve_dist
    assert 'test: ["CMD-SHELL", "python -c \\"import urllib.request; urllib.request.urlopen(\'http://127.0.0.1:4173/\')\\""]' in compose_contents
    assert "set $frontend_upstream http://frontend:4173;" in (
        project_root / "infra" / "nginx" / "nginx.conf.template"
    ).read_text()


def test_repo_built_application_dockerfiles_run_as_non_root() -> None:
    project_root = Path(__file__).resolve().parents[2]

    dockerfiles = [
        project_root / "apps" / "activity-service" / "Dockerfile",
        project_root / "apps" / "catalog-service" / "Dockerfile",
        project_root / "apps" / "search-service" / "Dockerfile",
        project_root / "apps" / "file-service" / "Dockerfile",
        project_root / "apps" / "purge-worker" / "Dockerfile",
        project_root / "apps" / "storage-usage-worker" / "Dockerfile",
        project_root / "apps" / "frontend" / "Dockerfile",
    ]

    for dockerfile_path in dockerfiles:
        contents = dockerfile_path.read_text()
        assert "ARG APP_UID=10001" in contents
        assert "ARG APP_GID=10001" in contents
        assert 'useradd --system --uid "${APP_UID}" --gid "${APP_GID}"' in contents
        assert "USER 10001:10001" in contents


def test_stateless_app_services_use_read_only_rootfs_with_tmpfs() -> None:
    project_root = Path(__file__).resolve().parents[2]
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()

    def service_block(service_name: str) -> str:
        match = re.search(rf"^  {re.escape(service_name)}:\n(?P<body>(?:^(?:    ).*\n?)*)", compose_contents, re.MULTILINE)
        assert match is not None
        return match.group("body")

    expected_contracts = {
        "frontend": ["read_only: true", "tmpfs:", "- /tmp"],
        "catalog-service": ["read_only: true", "tmpfs:", "- /tmp"],
        "search-service": ["read_only: true", "tmpfs:", "- /tmp"],
        "activity-service": ["read_only: true", "tmpfs:", "- /tmp"],
        "file-service": ["read_only: true", "tmpfs:", "- /tmp"],
        "purge-worker": ["read_only: true", "tmpfs:", "- /tmp"],
        "storage-usage-worker": ["read_only: true", "tmpfs:", "- /tmp"],
    }

    for service_name, snippets in expected_contracts.items():
        block = service_block(service_name)
        for snippet in snippets:
            assert snippet in block


def test_repo_built_app_services_use_least_privilege_container_settings() -> None:
    project_root = Path(__file__).resolve().parents[2]
    compose_contents = (project_root / "infra" / "docker" / "compose" / "docker-compose.yml").read_text()

    def service_block(service_name: str) -> str:
        match = re.search(rf"^  {re.escape(service_name)}:\n(?P<body>(?:^(?:    ).*\n?)*)", compose_contents, re.MULTILINE)
        assert match is not None
        return match.group("body")

    expected_contracts = {
        "frontend": ['cap_drop: ["ALL"]', "security_opt:", "- no-new-privileges:true"],
        "catalog-service": ['cap_drop: ["ALL"]', "security_opt:", "- no-new-privileges:true"],
        "search-service": ['cap_drop: ["ALL"]', "security_opt:", "- no-new-privileges:true"],
        "activity-service": ['cap_drop: ["ALL"]', "security_opt:", "- no-new-privileges:true"],
        "file-service": ['cap_drop: ["ALL"]', "security_opt:", "- no-new-privileges:true"],
        "purge-worker": ['cap_drop: ["ALL"]', "security_opt:", "- no-new-privileges:true"],
        "storage-usage-worker": ['cap_drop: ["ALL"]', "security_opt:", "- no-new-privileges:true"],
    }

    for service_name, snippets in expected_contracts.items():
        block = service_block(service_name)
        for snippet in snippets:
            assert snippet in block


def test_read_only_python_runtimes_disable_bytecode_writes() -> None:
    project_root = Path(__file__).resolve().parents[2]

    for relative_path in [
        "apps/frontend/Dockerfile",
        "apps/catalog-service/Dockerfile",
        "apps/search-service/Dockerfile",
        "apps/activity-service/Dockerfile",
        "apps/file-service/Dockerfile",
        "apps/purge-worker/Dockerfile",
        "apps/storage-usage-worker/Dockerfile",
    ]:
        contents = (project_root / relative_path).read_text()
        assert "ENV PYTHONDONTWRITEBYTECODE=1" in contents


def test_docs_classify_persistent_volume_and_export_retention() -> None:
    project_root = Path(__file__).resolve().parents[2]
    deployment_doc = (project_root / "docs" / "deployment.md").read_text()
    microservices_doc = (project_root / "docs" / "microservices.md").read_text()

    for volume_name in [
        "postgres-data",
        "mongodb-data",
        "minio-data",
        "elasticsearch-data",
        "keycloak-import-data",
    ]:
        assert volume_name in deployment_doc
        assert volume_name in microservices_doc

    assert "Treat it as sensitive operational data rather than casual long-term retention." in deployment_doc
    assert "rendered realm-import/bootstrap support files" in deployment_doc
    assert "not a durable source-of-truth backup target" in deployment_doc
    assert "sensitive operational observability state for logs, metrics, and derived usage views" in microservices_doc
    assert "rendered Keycloak bootstrap/import helper state, not a durable source-of-truth backup target" in microservices_doc
    assert "infra/kibana/export.ndjson" in deployment_doc
    assert "raw intermediate export artifact" in deployment_doc
    assert "infra/kibana/studyvault-observability.ndjson" in deployment_doc
    assert "normalized repo-safe bootstrap bundle" in deployment_doc


def test_python_dependency_lockfile_contract_is_pinned() -> None:
    project_root = Path(__file__).resolve().parents[2]
    requirements_in = (project_root / "requirements.in").read_text()
    requirements_txt = (project_root / "requirements.txt").read_text()
    readme = (project_root / "README.md").read_text()
    tests_readme = (project_root / "tests" / "README.md").read_text()
    deployment_doc = (project_root / "docs" / "deployment.md").read_text()

    assert "fastapi>=" in requirements_in
    assert "joserfc>=" in requirements_in
    assert "pytest>=" in requirements_in
    assert "fastapi==" in requirements_txt
    assert "joserfc==" in requirements_txt
    assert "pytest==" in requirements_txt
    assert "pytest-asyncio==" in requirements_txt
    assert "# This file is autogenerated by pip-compile" in requirements_txt
    assert "pip-compile --output-file=requirements.txt requirements.in" in requirements_txt
    assert "requirements.in" in readme
    assert "requirements.in" in tests_readme
    assert "requirements.in" in deployment_doc


def test_gitleaks_config_allowlists_fake_env_fixtures() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    gitleaks_config = (repo_root / ".gitleaks.toml").read_text()

    assert "useDefault = true" in gitleaks_config
    assert "studyvault-named-secrets" in gitleaks_config
    assert "studyvault-db-urls-with-passwords" in gitleaks_config
    assert "studyvault-private-keys" in gitleaks_config
    assert r"(?:^|.*/)StudyVault/\.env\.example$" in gitleaks_config
    assert r"(?:^|.*/)StudyVault/\.env\.test$" in gitleaks_config
    assert r"(?:^|.*/)StudyVault/README\.md$" not in gitleaks_config
    assert r"(?:^|.*/)StudyVault/SECURITY_REVIEW\.md$" not in gitleaks_config
    assert r"(?:^|.*/)StudyVault/docs/deployment\.md$" not in gitleaks_config
    assert r"(?:^|.*/)StudyVault/infra/docker/compose/docker-compose\.yml$" not in gitleaks_config
    assert r"(?:^|.*/)StudyVault/tests/smoke/test_compose_assets\.py$" not in gitleaks_config
    assert r"(?:^|.*/)StudyVault/apps/activity-service/app/core/config\.py$" not in gitleaks_config
    assert r"(?:^|.*/)StudyVault/apps/catalog-service/app/core/config\.py$" not in gitleaks_config
    assert "studyvault-keycloak-db-password-change-me" in gitleaks_config
    assert "studyvault-internal-token-change-me" in gitleaks_config
    assert "replace-with-minio-secret-key" in gitleaks_config
    assert "replace-with-a-strong-secret" in gitleaks_config
    assert "internal-demo-token" in gitleaks_config
    assert "internal-test-token" in gitleaks_config
    assert "minioadmin" in gitleaks_config

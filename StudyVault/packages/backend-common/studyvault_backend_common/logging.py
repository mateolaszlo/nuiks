from __future__ import annotations

import logging
import re
import sys
import time
from contextvars import ContextVar
from ipaddress import ip_address
from typing import Any
from uuid import uuid4

import structlog
from fastapi import FastAPI, Request
from pythonjsonlogger.json import JsonFormatter
from starlette.middleware.base import BaseHTTPMiddleware


request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")
service_name_ctx: ContextVar[str] = ContextVar("service_name", default="unknown-service")
configured_service_name = "unknown-service"
SLOW_REQUEST_THRESHOLD_MS = 250.0
SUPPRESSED_SUCCESS_PATHS = {"/health"}
REQUEST_ID_MAX_LENGTH = 64
REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]+$")
REDACTED = "[REDACTED]"
SENSITIVE_FIELD_NAMES = {
    "authorization",
    "cookie",
    "set-cookie",
    "x-internal-token",
    "password",
    "temporary_password",
    "reset_secret",
    "reset_link",
    "token",
    "access_token",
    "refresh_token",
    "secret",
    "database_url",
    "mongodb_url",
    "catalog_database_url",
    "search_mongodb_url",
    "activity_mongodb_url",
}
BEARER_TOKEN_PATTERN = re.compile(r"Bearer\s+[A-Za-z0-9._~+/=-]+", re.IGNORECASE)
URL_CREDENTIALS_PATTERN = re.compile(r"([a-z][a-z0-9+.-]*://)([^:@/\s]+):([^@/\s]+)@", re.IGNORECASE)
KEY_VALUE_SECRET_PATTERN = re.compile(
    r"\b("
    r"authorization|cookie|set-cookie|x-internal-token|"
    r"password|temporary_password|reset_secret|reset_link|"
    r"token|access_token|refresh_token|secret|"
    r"database_url|mongodb_url|catalog_database_url|search_mongodb_url|activity_mongodb_url"
    r")\b\s*[:=]\s*([^\s,;&\"]+)",
    re.IGNORECASE,
)
def _redact_string(value: str) -> str:
    redacted = BEARER_TOKEN_PATTERN.sub("Bearer [REDACTED]", value)
    redacted = URL_CREDENTIALS_PATTERN.sub(r"\1[REDACTED]@", redacted)
    return KEY_VALUE_SECRET_PATTERN.sub(lambda match: f"{match.group(1)}={REDACTED}", redacted)


def _redact_value(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: _redact_mapping_entry(key, nested) for key, nested in value.items()}
    if isinstance(value, list):
        return [_redact_value(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_redact_value(item) for item in value)
    if isinstance(value, set):
        return {_redact_value(item) for item in value}
    if isinstance(value, str):
        return _redact_string(value)
    return value


def _redact_mapping_entry(key: Any, value: Any) -> Any:
    if isinstance(key, str) and key.lower() in SENSITIVE_FIELD_NAMES:
        return REDACTED
    return _redact_value(value)


def _redact_structlog_event(
    _: Any,
    __: str,
    event_dict: dict[str, Any],
) -> dict[str, Any]:
    return {key: _redact_mapping_entry(key, value) for key, value in event_dict.items()}


class RedactingJsonFormatter(JsonFormatter):
    def add_fields(
        self,
        log_record: dict[str, Any],
        record: logging.LogRecord,
        message_dict: dict[str, Any],
    ) -> None:
        super().add_fields(log_record, record, message_dict)
        for key, value in list(log_record.items()):
            log_record[key] = _redact_mapping_entry(key, value)


class ContextDefaultsFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if not hasattr(record, "service"):
            record.service = service_name_ctx.get() or configured_service_name
        if not hasattr(record, "request_id"):
            record.request_id = request_id_ctx.get()
        return True


def configure_logging(service_name: str) -> None:
    global configured_service_name
    configured_service_name = service_name
    service_name_ctx.set(service_name)
    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(ContextDefaultsFilter())
    handler.setFormatter(
        RedactingJsonFormatter(
            "%(asctime)s %(levelname)s %(name)s %(message)s %(service)s %(request_id)s"
        )
    )

    root_logger = logging.getLogger()
    root_logger.handlers.clear()
    root_logger.setLevel(logging.INFO)
    root_logger.addHandler(handler)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)

    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            _redact_structlog_event,
            structlog.processors.JSONRenderer(),
        ],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )
    structlog.contextvars.bind_contextvars(service=service_name)


def get_logger(name: str):
    return structlog.get_logger(name)


def bind_authenticated_user(
    *,
    user_id: str,
    username: str | None = None,
    email: str | None = None,
) -> None:
    values = {"user_id": user_id}
    if username:
        values["username"] = username
    if email:
        values["email"] = email
    structlog.contextvars.bind_contextvars(**values)


def should_log_request(*, path: str, status_code: int, duration_ms: float) -> bool:
    if status_code >= 400:
        return True
    if path in SUPPRESSED_SUCCESS_PATHS:
        return False
    return duration_ms >= SLOW_REQUEST_THRESHOLD_MS


def sanitize_request_id(value: str | None) -> str:
    if value and len(value) <= REQUEST_ID_MAX_LENGTH and REQUEST_ID_PATTERN.fullmatch(value):
        return value
    return str(uuid4())


def _first_forwarded_ip(value: str | None) -> str | None:
    if not value:
        return None
    candidate = value.split(",", 1)[0].strip()
    return candidate or None


def _normalize_ip(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return str(ip_address(value))
    except ValueError:
        return None


def _get_client_ip(request: Request) -> tuple[str | None, str]:
    forwarded = _normalize_ip(_first_forwarded_ip(request.headers.get("x-forwarded-for")))
    if forwarded:
        return forwarded, "x-forwarded-for"
    client_host = _normalize_ip(request.client.host if request.client else None)
    if client_host:
        return client_host, "request-client"
    return None, "unknown"


def _route_template(request: Request) -> str:
    route = request.scope.get("route")
    path_template = getattr(route, "path", None)
    return path_template if isinstance(path_template, str) and path_template else request.url.path


def _content_length(value: str | None) -> int | None:
    if not value:
        return None
    try:
        return int(value)
    except ValueError:
        return None


def _request_context(request: Request) -> dict[str, Any]:
    client_ip, client_ip_source = _get_client_ip(request)
    return {
        "path": request.url.path,
        "method": request.method,
        "scheme": request.url.scheme,
        "host": request.headers.get("host"),
        "client_ip": client_ip,
        "client_ip_source": client_ip_source,
        "forwarded_for": request.headers.get("x-forwarded-for"),
        "user_agent": request.headers.get("user-agent"),
        "request_content_length": _content_length(request.headers.get("content-length")),
        "request_content_type": request.headers.get("content-type"),
    }


class RequestLoggingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        structlog.contextvars.clear_contextvars()
        request_id = sanitize_request_id(request.headers.get("x-request-id"))
        request_id_ctx.set(request_id)
        request_context = _request_context(request)
        structlog.contextvars.bind_contextvars(
            service=configured_service_name,
            request_id=request_id,
            **request_context,
        )
        logger = get_logger(__name__)
        start = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception as exc:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            request_context["route_template"] = _route_template(request)
            logger.exception(
                "request failed",
                event_name="request_failed",
                event_category="request",
                request_outcome="exception",
                status_code=500,
                duration_ms=duration_ms,
                error=str(exc),
                **request_context,
            )
            raise

        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        if should_log_request(
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=duration_ms,
        ):
            request_context["route_template"] = _route_template(request)
            logger.info(
                "request completed",
                event_name="request_completed",
                event_category="request",
                request_outcome=(
                    "server_error"
                    if response.status_code >= 500
                    else "client_error"
                    if response.status_code >= 400
                    else "success"
                ),
                status_code=response.status_code,
                duration_ms=duration_ms,
                response_content_length=_content_length(response.headers.get("content-length")),
                response_content_type=response.headers.get("content-type"),
                **request_context,
            )
        response.headers["x-request-id"] = request_id
        return response


def install_request_logging(app: FastAPI) -> None:
    app.add_middleware(RequestLoggingMiddleware)

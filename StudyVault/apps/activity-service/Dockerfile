FROM python:3.12-slim

ARG APP_UID=10001
ARG APP_GID=10001

WORKDIR /app

COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

RUN groupadd --system --gid "${APP_GID}" studyvault \
    && useradd --system --uid "${APP_UID}" --gid "${APP_GID}" --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin studyvault

COPY --chown=${APP_UID}:${APP_GID} packages/backend-common /app/packages/backend-common
COPY --chown=${APP_UID}:${APP_GID} apps/activity-service /app/apps/activity-service

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONPATH=/app/packages/backend-common:/app/apps/activity-service
WORKDIR /app/apps/activity-service

EXPOSE 8000

USER 10001:10001

CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]

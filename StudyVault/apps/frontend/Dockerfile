FROM node:20-alpine AS build

WORKDIR /app

COPY apps/frontend/package.json ./package.json
COPY apps/frontend/package-lock.json ./package-lock.json
RUN npm ci

COPY apps/frontend ./
RUN npm run build

FROM python:3.12-slim

ARG APP_UID=10001
ARG APP_GID=10001

WORKDIR /app

RUN apt-get update \
    && apt-get upgrade -y \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid "${APP_GID}" studyvault \
    && useradd --system --uid "${APP_UID}" --gid "${APP_GID}" --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin studyvault \
    && mkdir -p /usr/share/nginx/html \
    && chown -R "${APP_UID}:${APP_GID}" /app /usr/share/nginx

COPY --chown=${APP_UID}:${APP_GID} apps/frontend/serve_dist.py /app/serve_dist.py
COPY --from=build --chown=${APP_UID}:${APP_GID} /app/dist /usr/share/nginx/html
ENV PYTHONDONTWRITEBYTECODE=1

EXPOSE 4173

USER 10001:10001

CMD ["python", "/app/serve_dist.py"]

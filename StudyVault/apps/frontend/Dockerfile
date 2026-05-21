FROM node:20-alpine AS build

WORKDIR /app

COPY apps/frontend/package.json ./package.json
COPY apps/frontend/package-lock.json ./package-lock.json
RUN npm ci

COPY apps/frontend ./
RUN npm run build

FROM python:3.12-slim

WORKDIR /app

RUN apt-get update \
    && apt-get upgrade -y \
    && rm -rf /var/lib/apt/lists/*

COPY apps/frontend/serve_dist.py /app/serve_dist.py
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 4173

CMD ["python", "/app/serve_dist.py"]

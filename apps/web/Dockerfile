# Контекст сборки — корень репозитория: docker build -f apps/web/Dockerfile --target <цель> .

FROM node:26-slim AS deps
WORKDIR /repo
RUN chown node:node /repo
USER node
# Сначала только манифесты: слой с зависимостями пересобирается, когда меняются они
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node apps/api/package.json apps/api/
COPY --chown=node:node apps/web/package.json apps/web/
COPY --chown=node:node packages/contracts/package.json packages/contracts/
RUN npm ci --no-audit --no-fund

FROM deps AS source
COPY --chown=node:node tsconfig.base.json ./
COPY --chown=node:node packages/contracts packages/contracts
COPY --chown=node:node apps/web apps/web
WORKDIR /repo/apps/web

FROM source AS dev
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]

FROM source AS build
RUN npm run build

FROM caddy:2-alpine AS runtime
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
# Порт 8080 не требует прав; Caddy пишет только в эти два каталога
RUN chown -R 1000:1000 /config /data
USER 1000:1000
EXPOSE 8080

FROM mcr.microsoft.com/playwright:v1.66.1-noble AS e2e
WORKDIR /repo
RUN chown pwuser:pwuser /repo
USER pwuser
COPY --chown=pwuser:pwuser package.json package-lock.json ./
COPY --chown=pwuser:pwuser apps/api/package.json apps/api/
COPY --chown=pwuser:pwuser apps/web/package.json apps/web/
COPY --chown=pwuser:pwuser packages/contracts/package.json packages/contracts/
RUN npm ci --no-audit --no-fund
COPY --chown=pwuser:pwuser tsconfig.base.json ./
COPY --chown=pwuser:pwuser packages/contracts packages/contracts
COPY --chown=pwuser:pwuser apps/web apps/web
COPY --chown=pwuser:pwuser --from=build /repo/apps/web/dist apps/web/dist
WORKDIR /repo/apps/web
CMD ["npx", "playwright", "test"]

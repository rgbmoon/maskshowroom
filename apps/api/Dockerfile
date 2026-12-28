# Контекст сборки — корень репозитория: см. compose.yaml

FROM node:26-slim AS manifests
WORKDIR /app
# Только манифесты: слой с зависимостями пересобирается, когда меняются они, а не исходники
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM manifests AS sources
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY apps/api apps/api

FROM sources AS dev
WORKDIR /app/apps/api
# Именно tsx/esm: полный tsx подменяет и require, и @nestjs/core оказывается в двух экземплярах
CMD ["node", "--watch", "--import", "tsx/esm", "src/main.ts"]

FROM sources AS test
CMD ["npm", "run", "test:db", "-w", "@maskshowroom/api"]

FROM sources AS build
RUN npm run build -w @maskshowroom/api

FROM manifests AS runtime
ENV NODE_ENV=production
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev -w @maskshowroom/api --no-audit --no-fund
COPY --from=build /app/apps/api/dist apps/api/dist
# Новый том берёт владельца отсюда: иначе он принадлежал бы root, и API не смог бы писать файлы
RUN install -d -o node -g node /data
WORKDIR /app/apps/api
USER node
CMD ["node", "dist/main.js"]

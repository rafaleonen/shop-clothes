# syntax=docker/dockerfile:1
#
# Um Dockerfile para o workspace inteiro, uma imagem por serviço (um target cada):
#
#   docker build --target api          -t shop-api .
#   docker build --target payment      -t shop-payment .
#   docker build --target delivery     -t shop-delivery .
#   docker build --target notification -t shop-notification .
#
# O install e o build rodam uma vez, no estágio `build`; o `pnpm deploy` copia cada app
# só com o `dist` (campo "files" do package.json) e as dependências de produção dele.
#
# O worker da api usa a imagem `api` com outro comando (no ECS, `command` da task definition):
#   node --import ./dist/worker-instrumentation.js dist/worker.js
#
# A configuração vem só de variáveis de ambiente (sem .env na imagem).

ARG NODE_VERSION=26
ARG PNPM_VERSION=12.26.0

# ---------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS build
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /repo

# Manifestos primeiro: o `pnpm fetch` só refaz o download quando o lockfile muda.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm fetch --store-dir /pnpm/store

COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --store-dir /pnpm/store

RUN pnpm --filter "./apps/*" run build

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    for app in api payment delivery notification; do \
      pnpm --filter="$app" --prod deploy --store-dir /pnpm/store "/out/$app"; \
    done

# ---------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
USER node
# Os apps tratam SIGTERM (graceful shutdown); o node como PID 1 recebe o sinal do `docker stop`
# e do ECS direto, porque o CMD é exec form (sem shell no meio).

# ---------------------------------------------------------------------------------------
FROM runtime AS api
COPY --from=build --chown=node:node /out/api ./
EXPOSE 8080
CMD ["node", "--import", "./dist/instrumentation.js", "dist/server.js"]

# ---------------------------------------------------------------------------------------
FROM runtime AS payment
COPY --from=build --chown=node:node /out/payment ./
EXPOSE 8081
CMD ["node", "dist/server.js"]

# ---------------------------------------------------------------------------------------
FROM runtime AS delivery
COPY --from=build --chown=node:node /out/delivery ./
CMD ["node", "dist/worker.js"]

# ---------------------------------------------------------------------------------------
FROM runtime AS notification
COPY --from=build --chown=node:node /out/notification ./
CMD ["node", "dist/worker.js"]

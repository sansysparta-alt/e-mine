# Image de apps/web (Next.js, sortie « standalone »). Contexte : racine du dépôt.
#   docker build -f apps/web/Dockerfile -t emine-web .
FROM node:26-slim AS build
RUN npm install --global pnpm@12.16.1
WORKDIR /depot
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
# Seuls les paquets utiles sont installés (les simulateurs, l'API et les tests n'en font pas partie).
RUN pnpm install --frozen-lockfile --filter @emine/web...
ENV NEXT_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @emine/api-client generate && pnpm --filter @emine/web build

FROM node:26-slim
RUN groupadd --system emine && useradd --system --gid emine --home-dir /app emine
WORKDIR /depot
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=emine:emine /depot/apps/web/.next/standalone ./
COPY --from=build --chown=emine:emine /depot/apps/web/.next/static ./apps/web/.next/static
USER emine
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

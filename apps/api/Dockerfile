# syntax=docker/dockerfile:1
# Build from the repository root:  docker build -f apps/api/Dockerfile -t club-api .

FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/config/package.json packages/config/
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter "@club/api..."
COPY packages/config packages/config
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/api apps/api
RUN pnpm --filter @club/shared build \
 && pnpm --filter @club/db build \
 && pnpm --filter @club/api build \
 && pnpm --filter @club/api deploy --legacy --prod /out

# One-off job: apply migrations and seed dictionaries + the first administrator.
FROM build AS migrate
WORKDIR /repo/packages/db
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && pnpm seed"]

FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]

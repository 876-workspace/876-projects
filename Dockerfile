# Projects Community: self-host images. Build with --target api or --target web.
# Both targets share one build stage and keep the workspace dependencies, so the
# images are large but start with the repository's own scripts.
FROM node:22-slim AS build
ENV PNPM_HOME=/pnpm CI=1 NEXT_TELEMETRY_DISABLED=1
ENV PATH=$PNPM_HOME:$PATH COREPACK_HOME=/opt/corepack
# pnpm is fetched once at build time so the non-root runtime user never downloads it.
RUN corepack enable && corepack prepare pnpm@11.3.0 --activate && chmod -R a+rX /opt/corepack
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
# The API bundle and the Next.js build run without a database.
RUN pnpm build:api
# NEXT_PUBLIC_* values are compiled into the web build.
ARG NEXT_PUBLIC_PROJECTS_API_URL=http://localhost:4030
ARG NEXT_PUBLIC_PROJECTS_URL=http://localhost:3008
ENV NEXT_PUBLIC_PROJECTS_API_URL=$NEXT_PUBLIC_PROJECTS_API_URL \
    NEXT_PUBLIC_PROJECTS_URL=$NEXT_PUBLIC_PROJECTS_URL
RUN pnpm build

FROM build AS api
ENV NODE_ENV=production PORT=4030
# Writable mount point for the default disk storage provider.
RUN mkdir -p /data/storage && chown node:node /data/storage
USER node
EXPOSE 4030
CMD ["pnpm", "start:api"]

FROM build AS web
ENV NODE_ENV=production PORT=3008
RUN mkdir -p .next/cache && chown -R node:node .next/cache
USER node
EXPOSE 3008
CMD ["pnpm", "start"]

---
title: Develop 876 Projects locally
summary: Set up the five workspace packages, run the Next.js web app and Express API locally, verify with targeted tests, and manage local MCP client builds.
layer: guides
kind: quickstart
sources:
  - package.json
  - pnpm-workspace.yaml
  - apps/api/package.json
  - apps/api/scripts/hosted-providers-loader.mjs
  - scripts/876-projects-mcp
  - sdk/src/client-compat.ts
  - src/app/(app)/agents/page.tsx
replaces:
  - /root/projects/876-projects/docs/development/README.md
  - /root/projects/876-projects/docs/development/web.md
---

# Develop 876 Projects locally

The 876 Projects repository contains five pnpm workspaces: the root Next.js web application, the Express API package, the public TypeScript SDK (`@876/projects`), the stdio MCP server (`@876/projects-mcp`), and the CLI and agent daemon (`@876/agent-runtime`).

## Before you begin

- Install **Node.js 22.13+** and **pnpm 11.3.0**.
- Have a PostgreSQL database ready for the API package.
- Keep service credentials out of browser bundles: provider origins (such as upstream identity or billing URLs) belong only in the API environment, while the web app, MCP server, and CLI talk only to `PROJECTS_API_URL`.

## Steps

{% steps variant="numbered" %}
{% step title="Install dependencies and generate the Prisma client" scope="operator" expanded=true %}
{% code language="bash" title="Install and generate" %}
```bash
pnpm install --offline
pnpm generate
```
{% /code %}

Use `pnpm install` instead when your local pnpm store has not been populated yet.
{% /step %}

{% step title="Configure local environment files" scope="operator" expanded=true %}
Copy the root example environment file for the Next.js web host and the API package's example environment file for the Express API. Unset provider selectors default to `local` (Community mode); hosted distributions explicitly set `876` and supply build-time extension entry points (`PROJECTS_EXTENSIONS_ENTRY`, `PROJECTS_PROVIDERS_ENTRY`, `PROJECTS_API_EXTENSIONS_ENTRY`, `PROJECTS_MCP_EXTENSIONS_ENTRY`, and `PROJECTS_SCHEMA_EXTENSIONS_DIR`).
{% /step %}

{% step title="Start the development servers" scope="operator" expanded=true %}
{% code language="bash" title="Run web, API, and MCP locally" %}
```bash
# Start both web app (port 3008) and Express API
pnpm dev

# Or run individual services
pnpm dev:web
pnpm dev:api
pnpm dev:mcp
```
{% /code %}

Both web development and production builds use webpack (`--webpack`) so hosted build-time extension substitution behaves identically in dev and build (Turbopack is not used). Web development compiles the SDK before starting Next.js; rebuild the SDK (`pnpm --filter @876/projects build`) after editing SDK files while the web dev server is running. TypeScript API and MCP dev scripts read SDK source directly via the `projects-source` export condition.
{% /step %}

{% step title="Run targeted verification suites" scope="operator" expanded=true %}
{% code language="bash" title="Targeted checks and tests" %}
```bash
pnpm --filter @876/projects exec vitest run
pnpm --filter @876/projects-mcp exec vitest run
pnpm test:web
pnpm test:api
pnpm test:shared
pnpm check:instructions
```
{% /code %}

When running full typechecking (`pnpm typecheck`), give Node sufficient heap (`NODE_OPTIONS=--max-old-space-size=8192`). API tests that bind a local HTTP port require a runner permitting loopback listeners.
{% /step %}
{% /steps %}

## Result

The Next.js web app serves Projects, Issues, Goals, Delivery, `/agents` (polling live agent sessions behind the `projects-agents` flag and delivery permissions), `/fleet`, and the Progressive Docs reader on port `3008`, talking to the standalone Express API.

## Next

### Local MCP launcher and client compatibility

- The shared MCP launcher builds automatically from a clean detached checkout of `origin/main` (controlled by `PROJECTS_MCP_CHECKOUT`, fetching at most every `PROJECTS_MCP_FETCH_TTL` seconds, default `300`, and recording the built commit in `REVISION`). Set `PROJECTS_MCP_DIR` only for explicit local MCP development (dirty edits stamp `-dirty`).
- Every MCP request sends client identity headers (`x-projects-client`, `x-projects-client-revision`, `x-projects-client-version`). The API advertises its minimum supported client version on `/health` and responses (`PROJECTS_MIN_CLIENT_VERSION`, default `0.0.0`), rejecting older clients with HTTP `426` (`projects/client-outdated`) while continuing to serve unidentified requests. Run `pnpm --filter @876/projects-mcp doctor` or `eight76 mcp doctor` to verify revision currency.
- Read the Self-hosting configuration reference for local identity, OIDC, disk, and S3 setup, or the Vercel deployment runbook for production deployments.

{% under-the-hood title="Under the hood" targetEntity="application:876-projects" %}
Workspace layout is declared in `pnpm-workspace.yaml` (`.`, `apps/*`, `sdk`, `mcp`, `cli`). Root `package.json` owns Next.js (`src/app`), AI branding (`src/ai/branding/{react,assets,scripts}`), and root scripts; `apps/api/` owns Express (`apps/api/src/`), Prisma (`apps/api/prisma/`), providers (`apps/api/src/providers/`), and `apps/api/scripts/hosted-providers-loader.mjs` sharing `scripts/hosted-substitution-rule.mjs` with `apps/api/tsup.config.ts`. Public SDK contracts live in `sdk/src/` (`sdk/src/shared/` for shared adapters and `sdk/src/client-compat.ts` for SemVer compatibility).

{% source path="pnpm-workspace.yaml" role="owner" /%}
{% source path="package.json" role="owner" /%}
{% source path="apps/api/package.json" role="owner" /%}
{% source path="sdk/src/client-compat.ts" symbol="evaluateClientCompatibility" role="enforcer" /%}
{% source path="scripts/876-projects-mcp" role="owner" /%}
{% /under-the-hood %}

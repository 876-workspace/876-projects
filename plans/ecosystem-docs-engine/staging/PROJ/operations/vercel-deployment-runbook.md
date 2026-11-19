---
title: Vercel deployment runbook for 876 Projects
summary: Configure the 876-projects web and 876-projects-api Express Vercel projects from the shared root, run explicit migrations and seeds, and verify live crons.
layer: operations
kind: runbook
sources:
  - vercel.ts
  - server.js
  - package.json
  - apps/api/package.json
  - apps/api/tsup.config.ts
replaces:
  - /root/projects/876-projects/docs/development/deploy.md
---

# Vercel deployment runbook for 876 Projects

**Owner:** 876 Projects Operations.

Both the Next.js web project (`876-projects`) and the Express API project (`876-projects-api`) build from the repository root `.` using programmatic `vercel.ts`, switched solely by `PROJECTS_DEPLOY_TARGET`.

## Project settings and deploy pipeline

| Setting | Web (`876-projects`) | API (`876-projects-api`) |
| --- | --- | --- |
| Root Directory | `.` | `.` |
| Framework Preset | Next.js | Express |
| Install Command | `pnpm install --frozen-lockfile` | `pnpm install --frozen-lockfile` |
| Build Command | `pnpm build:next` | `pnpm build:api` |
| Output Directory | Framework default (`.next`, no override) | Express function output (never set a static Output Directory) |
| Node.js | `22.x` | `22.x` |
| `PROJECTS_DEPLOY_TARGET` | `web` or unset | `api` in every environment |

{% callout type="warning" title="Known entrypoint path mismatch in root server.js" %}
`apps/api/tsup.config.ts` (`outDir: 'dist'`) builds the API artifact to `apps/api/dist/index.js` and `apps/api/dist/server.js`, whereas root `server.js` currently exports from `./dist/server/index.js` (the path used before the API moved into its own workspace). Align `server.js` with `apps/api/dist/index.js` before you deploy `876-projects-api`; otherwise the Express function cannot import the API bundle.
{% /callout %}

Remove any legacy Ignored Build Step overrides containing `../../scripts/` or old monorepo package filters. Keep environment ownership strictly separated:

- **Web (`876-projects`):** Receives `PROJECTS_API_URL`, its scoped API credential, and session-cookie verification secrets only.
- **API (`876-projects-api`):** Exclusively receives `PROJECTS_DATABASE_URL`, `PROJECTS_DIRECT_DATABASE_URL`, and provider origins/credentials (Core, Billing, Storage, Work, Time, GitHub).

## Scheduled API cron jobs (`vercel.ts`)

When `PROJECTS_DEPLOY_TARGET=api`, `vercel.ts` registers 11 internal cron routes:

| Path | Schedule (UTC) |
| --- | --- |
| `/internal/cycles/schedule` | `0 * * * *` (hourly) |
| `/internal/automation/drain` | `0 6 * * *` (06:00 daily) |
| `/internal/github/webhooks/process` | `0 7 * * *` (07:00 daily) |
| `/internal/github/webhooks/retention` | `30 7 * * *` (07:30 daily) |
| `/internal/agent-artifact-retention` | `0 8 * * *` (08:00 daily) |
| `/internal/updates/reminders` | `0 8 * * *` (08:00 daily) |
| `/internal/delivery/reconcile` | `0 9 * * *` (09:00 daily) |
| `/internal/reconciliation/drain` | `0 9 * * *` (09:00 daily) |
| `/internal/software/binding-health` | `0 10 * * *` (10:00 daily) |
| `/internal/teams/group-bindings/reconcile` | `0 11 * * *` (11:00 daily) |
| `/internal/docs/teamspaces/reconcile` | `15 11 * * *` (11:15 daily) |

## Pre-deploy migrations, seeds, and rollout steps

`pnpm build:api` compiles the Express bundle without touching any database. Migrations and seeds are explicit pre-deploy steps:

{% steps variant="numbered" %}
{% step title="Verify target database, backups, and migration status" scope="operator" expanded=true %}
Confirm `PROJECTS_DIRECT_DATABASE_URL` points to the exact target environment's session-mode database and that current backups are verified before running migrations.
{% /step %}

{% step title="Apply database migrations and deployment seeds" scope="operator" expanded=true %}
```bash
pnpm db:migrate:deploy
pnpm db:seed:deployment
```

`pnpm db:seed:deployment` runs `pnpm generate`, `pnpm ai-catalog:seed`, and `pnpm guidance:seed`.
{% /step %}

{% step title="Deploy API and web targets separately and verify live health" scope="operator" expanded=true %}
Deploy `876-projects-api` first, then `876-projects`. Confirm:

- Deployed source revision matches expected commit on both Vercel projects.
- API `/health` responds `200` and reports expected `minClientVersion`.
- Login and `/callback` cookie forwarding succeed end-to-end.
- Both authorized and denied product API calls enforce permissions as expected.
- All 11 API cron paths are active in Vercel Cron Jobs.
{% /step %}
{% /steps %}

## Roll back and recovery

- **Code rollback:** Promote the previous known-good deployment in Vercel for `876-projects` and/or `876-projects-api`. Because migrations are additive-only, rolling back application code preserves schema compatibility.
- **Database recovery:** Restore from the verified pre-migration snapshot if an emergency data rollback is required; never run destructive schema resets against shared or production databases.

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| Vercel API deployment fails to import Express handler | Root `server.js` references stale `./dist/server/index.js` while `apps/api/tsup.config.ts` emits `apps/api/dist/index.js` | Fix root `server.js` import path (or align `apps/api/tsup.config.ts` output) before promoting |
| Automatic Git build runs wrong framework or skips API crons | `PROJECTS_DEPLOY_TARGET=api` missing in the Vercel environment | Set `PROJECTS_DEPLOY_TARGET=api` across Production, Preview, and Development on `876-projects-api` |
| Static 404 on API routes | Output Directory manually overridden on `876-projects-api` | Clear Output Directory so Vercel uses Express function detection via root `server.js` |

## Settings and sources

{% source path="vercel.ts" symbol="config" role="owner" /%}
{% source path="server.js" role="owner" /%}
{% source path="apps/api/tsup.config.ts" role="owner" /%}
{% source path="package.json" role="owner" /%}
{% source path="apps/api/package.json" role="owner" /%}

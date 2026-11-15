# Vercel deployment after Phase 5

These are the settings to apply to the two existing Vercel projects. Live
settings, project identity, environments, domains, and migration state have
not been verified here. No deployment or production migration is performed.
Read [the extraction record](../history/FREEZE.md) before restoring automation.

| Setting                  | Web: `876-projects`                          | API: `876-projects-api`                                      |
| ------------------------ | -------------------------------------------- | ------------------------------------------------------------ |
| Root Directory           | `.` (repository root; clear `apps/projects`) | `.` (repository root; clear `apps/projects-api`)             |
| Framework Preset         | Next.js                                      | Express                                                      |
| Install Command          | `pnpm install --frozen-lockfile`             | `pnpm install --frozen-lockfile`                             |
| Build Command            | `pnpm build:next`                            | `pnpm build:api`                                             |
| Output Directory         | Framework default, `.next`; no override      | Express function output; no static Output Directory override |
| Build artifact           | `.next/`                                     | `dist/server/index.js` and `dist/server/server.js`           |
| Runtime entry            | Next.js routes in `src/app/`                 | Root `server.js` exports `dist/server/index.js`              |
| Node.js                  | 22.x                                         | 22.x                                                         |
| `PROJECTS_DEPLOY_TARGET` | `web` or unset                               | `api` in every deployment environment                        |

Root `vercel.ts` selects the framework, build command, and API-only cron jobs
using `PROJECTS_DEPLOY_TARGET`. This keeps automatic Git deployments working
for two projects with the same Root Directory. Remove old Ignored Build Step
overrides containing `../../scripts/` or old package filters.

The API artifact is server code, not a static website: do not set its Output
Directory to `dist/server`. Vercel detects root `server.js` as an Express entry;
the independently built artifact supplies the app. These settings follow
[Vercel's Express entrypoint convention](https://vercel.com/docs/frameworks/backend/express)
and [programmatic project configuration](https://vercel.com/docs/project-configuration/vercel-ts).

Keep web and API environment ownership separate. The web needs the Projects
API origin, its scoped credential, and session-cookie verification settings.
Only the API receives Core, Billing, Storage, Work and Time provider origins,
database URLs, and provider credentials. Recheck both projects' preview and
production variables after changing roots.

`pnpm build:api` builds the Express artifact without touching a database. Run
migrations (`pnpm db:migrate:deploy`) and seeds (`pnpm db:seed:deployment`,
which runs `generate`, AI catalog seed, and guidance seed) as explicit release
steps before deploying the API. The orchestrator must verify the intended
database, migration status, and backup/recovery arrangements before authorizing
production migrations or deploys.

After applying settings, deploy each target separately and verify the
resulting project, source revision, `/health`, login/callback cookie forwarding,
authorized and denied product calls, and the retained API cron paths. A local
build does not prove a Vercel release or upstream provider readiness.

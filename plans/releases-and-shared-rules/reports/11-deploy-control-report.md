# Phase 11: deploy control — worker report

## 1. Result

done — Completed items 1, 2, and 3 of the `Code (worker)` section in `plans/releases-and-shared-rules/briefs/11-deploy-control.md`. In `/root/projects/876-releases-wt` (`feat/releases-and-shared-rules`), `scripts/vercel-ignore-build.mjs` now skips production builds (`VERCEL_ENV === 'production'`) unless `VERCEL_GIT_COMMIT_REF` starts with `release/`, while leaving preview dependency-graph behavior unchanged, with unit and CLI tests in `scripts/vercel-ignore-build.test.mjs`. In `/root/projects/876-projects` (`feature/releases-and-shared-rules`), `vercel.ts` now builds the API with `pnpm build:api`, `package.json` splits `build:api:deployment` into `db:migrate:deploy` and `db:seed:deployment` (retaining `db:deploy` for workspace checks), `docs/deployment/netlify.md`, `.agents/skills/deployment/references/procedure.md`, `docs/development/deploy.md`, and `apps/api/README.md` document `pnpm db:migrate:deploy` as an explicit release step, and `plans/releases-and-shared-rules/verification/deploy-config.json` records `ReleaseUnit.deployConfig` values for all six pilot units using env var names and exact Netlify CLI commands. No provider settings were touched, no `vercel`/`netlify` commands were run, and nothing was committed, pushed, or deployed.

## 2. Changes

- `/root/projects/876-releases-wt/scripts/vercel-ignore-build.mjs` — Added `VERCEL_ENV === 'production'` branch gate skipping non-`release/` refs with `Production builds only come from release branches (eight76 deploy).` and exported `evaluateVercelIgnoreBuild`.
- `/root/projects/876-releases-wt/scripts/vercel-ignore-build.test.mjs` — Added `node --test` unit and CLI subprocess tests covering production non-release skip, production `release/` dependency-graph evaluation, and preview behavior.
- `/root/projects/876-projects/vercel.ts` — Changed API `buildCommand` from `pnpm build:api:deployment` to `pnpm build:api`.
- `/root/projects/876-projects/package.json` — Removed `build:api:deployment` and added `db:migrate:deploy` and `db:seed:deployment`.
- `/root/projects/876-projects/docs/deployment/netlify.md` — Replaced `pnpm build:api:deployment` with explicit `pnpm db:migrate:deploy` and `pnpm db:seed:deployment` release steps before API deploy (plus Prettier table alignment).
- `/root/projects/876-projects/.agents/skills/deployment/references/procedure.md` — Documented `pnpm db:migrate:deploy` (and `pnpm db:seed:deployment`) as an explicit pre-deploy release step and noted Vercel builds run `pnpm build:api`.
- `/root/projects/876-projects/docs/development/deploy.md` — Updated API build command to `pnpm build:api` and documented `pnpm db:migrate:deploy` and `pnpm db:seed:deployment` as explicit release steps.
- `/root/projects/876-projects/apps/api/README.md` — Updated production deployment section from `pnpm build:api:deployment` to `pnpm build:api` plus explicit `pnpm db:migrate:deploy` and `pnpm db:seed:deployment` release steps.
- `/root/projects/876-projects/plans/releases-and-shared-rules/verification/deploy-config.json` — Added `ReleaseUnit.deployConfig` definitions for Invoice, Console, Core API, Billing API, Projects web, and Projects API with env var names for site IDs and commands from `docs/deployment/netlify.md`.

## 3. Checks

- `cd /root/projects/876-releases-wt && node --test scripts/vercel-ignore-build.test.mjs` → 5 passed, 0 failed → observed
- `cd /root/projects/876-releases-wt && node --test scripts/*.test.mjs` → 68 passed, 0 failed across 11 suites → observed
- `cd /root/projects/876-releases-wt && pnpm prettier --check scripts/vercel-ignore-build.mjs scripts/vercel-ignore-build.test.mjs` → exited 0 (`All matched files use Prettier code style!`) → observed
- `cd /root/projects/876-projects && pnpm exec tsx -e "import { readFileSync } from 'node:fs'; import { deployConfigSchema } from './apps/api/src/modules/releases/releases.schemas.js'; const data = JSON.parse(readFileSync('plans/releases-and-shared-rules/verification/deploy-config.json', 'utf8')); for (const u of data.units) { deployConfigSchema.parse(u.deployConfig); } console.log('Validated', data.units.length, 'pilot units');"` → exited 0 (`Validated 6 pilot units`) → observed
- `cd /root/projects/876-projects && pnpm check:architecture` → exited 0 (`API source, Prisma ownership, package delegation and deployment entrypoint boundaries passed.`) → observed
- `cd /root/projects/876-projects && pnpm check:instructions` → exited 0 (`Instruction hygiene passed: 54 rule files, 6 indexes, 0 local instruction files.`) → observed
- `cd /root/projects/876-projects && pnpm prettier --check vercel.ts package.json docs/deployment/netlify.md docs/development/deploy.md apps/api/README.md .agents/skills/deployment/references/procedure.md plans/releases-and-shared-rules/verification/deploy-config.json plans/releases-and-shared-rules/reports/11-deploy-control-report.md` → run after writing this report (see post-write check) → observed
- `tsc` for web app, `apps/api`, or `sdk` → not run (prohibited on main host per `00-shared-rules.md`) → not-run
- `vercel` / `netlify` CLI deploys or provider settings checks → not run (prohibited by prompt and brief scope) → not-run

## 4. Deviations

- Updated `docs/development/deploy.md` and `apps/api/README.md` in addition to `docs/deployment/netlify.md` and `.agents/skills/deployment/references/procedure.md` because both referenced the removed `pnpm build:api:deployment` script.
- Added `"db:seed:deployment"` alongside `"db:migrate:deploy"` in `/root/projects/876-projects/package.json` so the `ai-catalog:seed` and `guidance:seed` steps previously bundled inside `build:api:deployment` remain available as a separate command outside the Vercel/Netlify build. Kept `"db:deploy"` in `package.json` because `scripts/check-api-workspace.mjs` asserts its presence.
- Used `"siteEnv"` (e.g. `"NETLIFY_SITE_ID_INVOICE"`) and `"deployFrom"` in `deploy-config.json` rather than `"site"`, because `cli/src/deploy.ts` treats `deployConfig.site` as a literal `NETLIFY_SITE_ID` value rather than an environment variable name; the `command` string passes `--site $NETLIFY_SITE_ID_<UNIT>` directly as documented in `docs/deployment/netlify.md`.

## 5. TODO(guidance)

- None.

## 6. Findings

- In `/root/projects/876-projects/cli/src/deploy.ts`, `runInDetachedWorktree` sets `cwd` to `path.resolve(worktreeDir, unit.sourcePath)` (`apps/invoice`, `apps/console`, `apps/api`) and `executeProviderDeploy` sets `NETLIFY_SITE_ID` directly from `deployConfigString(unit, 'site')`. For Next.js monorepo units (`invoice`, `console`) and `projects-api`, `docs/deployment/netlify.md` specifies running `netlify deploy` from the repository root (`.`) or `deploy/netlify/api` rather than `unit.sourcePath`, and does not yet dereference an env var name in `deployConfig.site` or `deployConfig.siteEnv`.
- In `/root/projects/876-projects/cli/src/deploy.ts`, `resolveSmokeUrl` expects `deployConfig.smoke` to be a string, whereas `/root/projects/876-projects/apps/api/src/modules/releases/releases.schemas.ts` (`deployConfigSchema`) validates `smoke` as a strict object `{ url, expectStatus?, timeoutMs? }`.
- In `/root/projects/876-projects`, the working tree already contained uncommitted changes on `feature/releases-and-shared-rules` from earlier phases (`apps/api/src/modules/docs/docs.units.ts`, `apps/api/src/modules/releases/index.ts`, `apps/api/src/modules/releases/release-notices.ts`, `sdk/src/...`) that were left untouched.

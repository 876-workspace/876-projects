---
phase: final
size: large
target: Claude Code subagent, sonnet, effort medium
---

# Projects Cloud: hosted deploy option on Vercel (prebuilt)

## Goal

Make Projects Cloud (the pinned Community source with `packages/projects-hosted` substituted) deployable to Vercel as two projects: web `876-projects` and API `876-projects-api`. Build on **this host** and upload with `vercel deploy --prebuilt`, so Vercel's builders are never used. **Do not deploy.** The orchestrator deploys once, after review.

## Where you work

- The monorepo worktree `/root/wt-vercel-876`, branch `chore/vercel-efesto` (from `origin/main`). Commit nothing.
- Do **not** edit `/root/projects/876` (another worker uses it) or `/root/projects/876-projects`, apart from your report.
- `/root/wt-vercel-876` has no `node_modules`. Run `pnpm install --frozen-lockfile` there once.
- The host has 7.7 GB RAM plus 12 GB swap. Run one build at a time. `NODE_OPTIONS=--max-old-space-size=6000` is already the runner default for build.

## Context (read these, nothing else up front)

- `apps/projects/README.md`, `apps/projects/scripts/{run,config}.mjs`, `scripts/projects-source.mjs`, `projects/pin.json`.
- `docs/delivery/projects-cloud/cutover.md`. It describes Netlify; you are writing the Vercel equivalent.
- In the Community source worktree the runner creates (`.projects-source/current`): `apps/api/tsup.config.ts` (the hosted substitution happens only in this tsup build), `apps/api/src/index.ts` (`export default createApp()`), `deploy/876-hosted.env.example` (env contract), and `next.config.*` (web substitution through `PROJECTS_EXTENSIONS_ENTRY` / `PROJECTS_PROVIDERS_ENTRY`).
- Vercel projects already exist in team `efesto1` (`VERCEL_ORG_ID=team_JHgRpXBsU4355rwHGBXbHMHm`): `876-projects` = `prj_u06jGBRPyLo7Y4aNV76fMyjjPEdw`, `876-projects-api` = `prj_3SgBfO9wHPjdn6lWU9KW126wqmv3`. The CLI is logged in; always pass `--scope efesto1`. The orchestrator sets the env vars; you only read them with `vercel pull`.

## What to build

Add one script, `apps/projects/scripts/vercel.mjs`, plus a `package.json` script `vercel:projects` that calls it. Usage: `node apps/projects/scripts/vercel.mjs build <web|api>`. It must:

1. Call `ensureSource()` and `composeEnv()` exactly as `run.mjs` does, so the hosted entries are substituted. Reuse those functions; do not copy their logic.
2. **api:**
   1. In the source worktree, run `pnpm --filter @876/projects build` and then `pnpm build:api` (tsup, with substitution).
   2. Create a staging folder `apps/api/.vercel-stage/` containing `api/index.mjs` (`export { default } from '../../dist/index.js'`, adjusting the relative path to the real layout) and a `vercel.json` with one rewrite, `{ "source": "/(.*)", "destination": "/api" }`. The `vercel.json` has no crons and sets the function's `maxDuration` to 30 or less.
   3. Run `vercel pull --yes --environment=production` and `vercel build --prod` with `VERCEL_ORG_ID`/`VERCEL_PROJECT_ID` for `876-projects-api`, so Vercel traces dependencies (Prisma engine included) into `.vercel/output`.
   4. Print the output path.
3. **web:** in the source worktree root, run `vercel pull --yes --environment=production` and `vercel build --prod` for `876-projects` with the composed env, so Next builds with the hosted substitution. Print the output path.
4. Print the exact deploy command for each target, `VERCEL_ORG_ID=… VERCEL_PROJECT_ID=… vercel deploy --prebuilt --prod --scope efesto1` from the directory holding `.vercel/output`, and **do not run it**.
5. Exit non-zero on any failed step. Never print secret values.

Keep Vercel usage low by design:
- one serverless function for the whole API
- no Edge middleware added by you
- no crons
- no image optimisation config added
- `maxDuration` 30 s or less

## Done when

- `node apps/projects/scripts/vercel.mjs build api` and `… build web` both finish and produce `.vercel/output/config.json`. If `vercel pull` fails because env is still missing, run the builds with the env from `apps/projects/.env.example` filled with placeholder values. Say so in the report.
- `grep -r "hostedProvidersInstalled = true\|hostedProvidersInstalled:!0\|hostedProvidersInstalled=!0" <api output>` finds the substituted hosted providers in the API function bundle. Also do one equivalent check for the web output (a hosted marker string from `packages/projects-hosted`).
- `pnpm test:projects-hosted` passes in the worktree.
- `apps/projects/README.md` gets a short "Deploy to Vercel (prebuilt)" section describing what the script does.

## Report

Write `/root/projects/876-projects/plans/preferences-and-planning-records/reports/final-projects-cloud-vercel-report.md` with front matter `worker: { harness: claude-code, model: claude-sonnet-5-5, effort: medium }`. Include the outcome, the files changed, the output paths, the deploy commands, the verification table (command, result, observed / not run), peak memory or any OOM, and anything not done.

---
worker: { harness: claude-code, model: claude-sonnet-5-5, effort: medium }
---

# Projects Cloud on Vercel (prebuilt): report

## Outcome

Done. `node apps/projects/scripts/vercel.mjs build api` and `... build web` both finish and produce `.vercel/output/config.json`. Nothing was deployed or committed. `vercel pull` worked with the real production env (no placeholder env needed).

## Files changed (worktree /root/wt-vercel-876, uncommitted)

- `apps/projects/scripts/vercel.mjs` (new)
- `package.json` (root script `vercel:projects`)
- `apps/projects/README.md` ("Deploy to Vercel (prebuilt)" section)
- `packages/projects-hosted/src/providers/entry.ts`: added `export const hostedProvidersInstalled = true`. The pinned Community `providers/index.ts` imports it, and the API build failed without it ("No matching export"). Required fix, outside the brief's file list.
- `apps/api/vercel.json` was already modified in the worktree before I started (cron schedules); I did not touch it.

## Design notes / deviations

- Both targets build from `.projects-source/current` (the Community worktree root). For api the Vercel project settings are patched after `vercel pull` (framework null, install/build `true`, rootDirectory `apps/api/.vercel-stage`). Running `vercel build` inside the stage directory alone did not trace `dist/` or `node_modules` (function was 324K, no dist); with the stage as rootDirectory from the repo root, the function includes `apps/api/dist` and the pnpm dependencies (Prisma client/adapter included, ~30 MB).
- The stage also has `public/.keep` (Vercel requires a static output dir).
- Script generates Prisma clients of `projects-finance/portal/time` in the monorepo before the API build (hosted providers import them; the build failed without).
- `vercel build` output config.json for api has the `/api` rewrite route listed twice (vercel.json plus the root-dir mapping); harmless.
- Both builds write `.vercel` in the same worktree root, so the script saves `.vercel-api` and `.vercel-web`. Web function configs reference files (`.next/server/chunks/...`) relative to the worktree root, so deploy from there.

## Output paths

- API: /root/wt-vercel-876/.projects-source/06e5664dedc1c0c9cbe33e4c79038591afcf69f8/.vercel-api/output (current `.vercel` is web)
- Web: /root/wt-vercel-876/.projects-source/06e5664dedc1c0c9cbe33e4c79038591afcf69f8/.vercel/output (copy in `.vercel-web`)

## Deploy commands (NOT run), from /root/wt-vercel-876/.projects-source/current

- API: `rm -rf .vercel && cp -a .vercel-api .vercel && VERCEL_ORG_ID=team_JHgRpXBsU4355rwHGBXbHMHm VERCEL_PROJECT_ID=prj_3SgBfO9wHPjdn6lWU9KW126wqmv3 vercel deploy --prebuilt --prod --scope efesto1`
- Web: `rm -rf .vercel && cp -a .vercel-web .vercel && VERCEL_ORG_ID=team_JHgRpXBsU4355rwHGBXbHMHm VERCEL_PROJECT_ID=prj_u06jGBRPyLo7Y4aNV76fMyjjPEdw vercel deploy --prebuilt --prod --scope efesto1`

## Verification

| Command | Result | Status |
| --- | --- | --- |
| `node apps/projects/scripts/vercel.mjs build api` | exit 0, config.json present, ~1.5 min | observed |
| `node apps/projects/scripts/vercel.mjs build web` | exit 0, config.json present, ~6 min | observed |
| grep `hostedProvidersInstalled = true` in api output | found in `functions/api/index.func/apps/api/dist/chunk-RAZ5EDBH.js` (same file has PROJECTS-HOSTED-PROVIDERS-MARKER) | observed |
| web hosted marker | `PROJECTS-HOSTED-HEADER-MARKER` in `.next/server/chunks/69384.js`, listed in the `filePathMap` of web functions (activity, board, agents ...) | observed |
| `pnpm test:projects-hosted` | hosted 1444 passed, runner 4/4, drift 13/13 | observed |
| function runtime smoke (invoke deployed handler) | not run | not-run |
| `.vc-config.json` api: maxDuration 30, no crons | maxDuration 30 in stage config; `crons: []` | observed (stage build) |

## Memory

Peak RSS (`/usr/bin/time -v`): api build 2.6 GB, web build 4.6 GB. No OOM.

## Not done

- No deploy, no commit. No runtime smoke test of the API function (needs production env/DB).
- Web build still runs on Vercel runtime nodejs24.x per Next's default; not changed.
- `vercel pull` needs the orchestrator's env to be complete; the Sentry global-error warning appears in the web build and is not blocking.

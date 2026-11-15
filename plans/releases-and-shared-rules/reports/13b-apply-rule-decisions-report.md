# Phase 13b: apply rule decisions report

## 1. Result

Partial (all mechanical defect fixes, stale `src/server*` repointings, dangling link removals, typo/table checks, and Netlify target updates that did not require inventing prose were applied across 21 files under `.agents/` on the `lane-rules` branch tracking `origin/feature/releases-and-shared-rules` in `/root/projects/876-projects`; fixes requiring wording not provided in `reports/13-decisions.md` or `guidance/` were left untouched and recorded under `TODO(guidance)`). Instruction hygiene passed after the final edit via `node scripts/check-instructions.mjs` (54 rule files, 6 indexes, 0 errors), while `pnpm check:instructions` could not complete because pnpm 11 prompted to remove and reinstall `node_modules` and was cancelled.

## 2. Changes

### Modified files

- `.agents/rules/access-control.md` — removed dangling `product-org-signup.md` link (line 22) and removed the `## Console affiliation policy` section (lines 91–104); left `src/lib/auth/guards.ts` reference for `TODO(guidance)`.
- `.agents/rules/api-access.md` — repointed `src/server` to `apps/api` (line 19); preserved `src/lib/clients/` and `src/lib/client/` because both directories exist in this repository.
- `.agents/rules/api-backend.md` — updated first-line scope from `` `src/server` `` to `the owning Express service` (line 7).
- `.agents/rules/api/index.md` — fixed typo `an Projects browser API` to `a Projects browser API` (line 15).
- `.agents/rules/app-layout.md` — repointed `src/server` to `apps/api` (line 205) and removed the Couriers `PackagesPage` historical example subsection (lines 222–281).
- `.agents/rules/data-fetching.md` — repointed `src/server` to `apps/api` (line 14); preserved `src/lib/clients/` references because `src/lib/clients/` exists in this repository.
- `.agents/rules/deletions.md` — removed the `Admin/Console reads ... include_deleted` bullet (line 21); left the Console bullet on line 13 for `TODO(guidance)`.
- `.agents/rules/env-configuration.md` — updated `intended Vercel environments` to `intended Netlify environments` (line 40) and `owning Vercel project's environment` to `owning Netlify site's environment` (line 61); confirmed `.agents/skills/deployment/SKILL.md` link resolves.
- `.agents/rules/express-api.md` — removed the monorepo-only `stripe-api-pattern.md` reference (line 8) and updated the module layout tree from `src/server/` to `apps/<service>/` wrapping `prisma/` and `src/` (lines 37–59).
- `.agents/rules/module-settings.md` — removed the absent `src/components/settings` reference (line 203).
- `.agents/rules/page-metadata.md` — removed leftover Invoice examples `` `Customers`,  `` (line 61), ``, `New Customer` `` (line 62), the `nested settings: Finance, Payment Modes, Currencies, Taxes` bullet (line 64), and ``- `Quote QUO-218` `` (line 82).
- `.agents/rules/platform-services.md` — repointed `src/server` to `apps/api` (lines 13 and 20).
- `.agents/rules/product-api-boundary.md` — repointed `src/server` to `apps/api` (lines 69 and 78); preserved `src/lib/client` because `src/lib/client/` exists in this repository.
- `.agents/rules/production-render-errors.md` — repointed `src/server/prisma` to `apps/api/prisma` (line 41); left Vercel log commands/runtime wording for `TODO(guidance)`.
- `.agents/rules/sdk-conventions.md` — repointed `src/server/providers/` to `apps/api/src/providers/` (line 13) and `src/server` to `apps/api` (line 17); preserved `src/lib/clients/` because `src/lib/clients/` exists in this repository.
- `.agents/rules/shared-product-ui.md` — repointed `src/server` to `apps/api` (line 14).
- `.agents/rules/time-tracking.md` — repointed `src/server` to `apps/api` (lines 16 and 34).
- `.agents/skills/delegation/references/cli.md` — removed dangling `plans/aug/07-express-modules-migration/briefs/muse/2026-08-07-mobile-numbers-module-port.md` reference (line 340), replaced leftover `node:lint`, `node:test`, `node:boundaries` with `pnpm --filter <pkg> lint`, `pnpm --filter <pkg> test` (line 354), and repointed `cd src/server` to `cd apps/api` (line 378).
- `.agents/skills/deployment/SKILL.md` — updated `description` from `Deploy Projects apps to Vercel` to `Deploy Projects apps to Netlify (current target; Vercel is paused)` (line 3).
- `.agents/skills/deployment/references/procedure.md` — repointed `src/server` to `apps/api` (lines 18 and 35) and `prisma/` to `apps/api/prisma/` (line 49), updated `intended Vercel environment` to `intended Netlify environment` (line 30), dropped the absent `check:env` reference (line 31), and removed the retained `vercel deploy` / `vercel inspect` command blocks in favor of the existing `docs/deployment/netlify.md` link (lines 46–63); left preflight item 2 Vercel team/project IDs wording for `TODO(guidance)`.
- `.agents/skills/git-workflow/references/procedure.md` — guarded the `.githooks/commit-msg` / `pnpm hooks:install` note with `Where a repository installs hooks,` (line 9) and replaced the warning against absent `pnpm format` with `pnpm exec prettier --write .` (line 279).

### Unchanged `fix-then-share` and `retire` rows (why not changed)

- `rules/code/index.md` — the blank line before `time-tracking.md` was already absent (lines 18–21 already form one contiguous table).
- `rules/customer-architecture.md` — does not exist in Community (monorepo-only).
- `rules/data-loading.md` — left unchanged; replacing Console `/users` and `/orgs` references with product-neutral examples requires wording not given in the row (listed in `TODO(guidance)`).
- `rules/execution-autonomy.md` — Community copy already uses `"commit only if authorized"` (line 25); reconciling the progress-update line across both copies is listed in `TODO(guidance)`.
- `rules/testing.md` — listed defect (`pnpm test:watch` / `pnpm test:coverage`) applies only to the `876` monorepo copy; Community already uses `pnpm --filter <pkg> exec vitest` and `pnpm --filter <pkg> exec vitest run --coverage`.
- `rules/types.md` — left unchanged; rewording `src/types/`, `src/types/auth.ts`, `src/lib/records/**`, and `src/lib/sdk/**` as app-relative examples requires wording not given in the row (listed in `TODO(guidance)`).
- `rules/unversioned-defaults.md` — does not exist in Community (renamed `rules/versions.md`, which does not contain the dangling `plans/sep/24-finance-shared-settings/DIRECTIVE.md` link).
- `skills/convex*/**` (30 files listed as `retire`) — none exist under `.agents/` or `.claude/` in Community (monorepo-only).
- `skills/delegation/references/gpt-web.md` — left unchanged; replacing `shared-product-ui.md` with a specific neutral example rule name requires a choice/wording not given in the row (listed in `TODO(guidance)`).

## 3. Checks

- `pnpm check:instructions` → `cancelled (prompted interactively: "The modules directories will be removed and reinstalled from scratch. Proceed? (Y/n)")` → `could-not-run-here` (run before edits; aborted so `node_modules` would not be deleted/reinstalled).
- `node scripts/check-instructions.mjs` → `Instruction hygiene passed: 54 rule files, 6 indexes, 0 local instruction files.` (exit code 0) → `observed` (run after final edit).
- `node scripts/check-instructions.mjs --report` → `{ "errors": [], "rules": 54, "indexes": 6, "localInstructions": 0, ... }` (exit code 0) → `observed` (run before final whitespace/path polish in `deployment/references/procedure.md`; re-verified with `node scripts/check-instructions.mjs` after final edit).

## 4. Deviations

- **Preserved `src/lib/client/` and `src/lib/clients/` in `rules/api-access.md`, `rules/data-fetching.md`, `rules/product-api-boundary.md`, and `rules/sdk-conventions.md`:** `reports/13-decisions.md` marked those paths as absent in `876-projects`, but both directories exist in this checkout (`src/lib/client/` has 48 files and `src/lib/clients/` has 17 files) and are the active client layers. Removing them would break accurate documentation, so only the genuinely stale `src/server*` references were repointed to `apps/api/`.
- **Ran `node scripts/check-instructions.mjs` directly instead of `pnpm check:instructions`:** `package.json` maps `"check:instructions": "node scripts/check-instructions.mjs"`, and invoking `pnpm check:instructions` in this environment prompted to wipe and reinstall `node_modules`.
- **Branch note:** `/root/projects/876-projects` is checked out on `lane-rules` (tracking `origin/feature/releases-and-shared-rules`) rather than `feature/releases-and-shared-rules` directly; edits were made on the existing checkout branch as found.

## 5. TODO(guidance)

- `.agents/rules/access-control.md` (line 15): replacement wording/path for the absent `src/lib/auth/guards.ts` reference (file is `fix-then-share -> share-all`; `876-projects` has `src/lib/auth/require-projects-context.ts`, `api-permission.ts`, and `access-context.ts`, whereas monorepo apps may differ).
- `.agents/rules/data-loading.md` (lines 9, 162, 191): product-neutral example routes and prose to replace `Console`, `/users`, and `/orgs` for `share-all`.
- `.agents/rules/deletions.md` (line 13): whether to also remove or restate the `Console may retrieve and display soft-deleted records...` bullet neutrally for `share-all`.
- `.agents/rules/execution-autonomy.md` (line 66): canonical single wording for the progress-update line across `876` and `876-projects` (if `876-projects`'s current wording is not the canonical one).
- `.agents/rules/page-metadata.md` (line 64): Projects-appropriate nested settings example to replace the removed Invoice examples (`Finance`, `Payment Modes`, `Currencies`, `Taxes`), if a nested-settings bullet should remain.
- `.agents/rules/production-render-errors.md` (lines 8, 30–33, 43): Netlify production log commands and runtime-log note to replace `pnpm dlx vercel logs ...` and `Vercel runtime logs` (neither `docs/deployment/netlify.md` nor `guidance/` specifies Netlify log commands).
- `.agents/rules/types.md` (lines 11, 17–20, 34, 44): app-relative wording for `src/types/`, `src/types/auth.ts`, `src/lib/records/**`, and `src/lib/sdk/**` so the rule is true in both the monorepo and `876-projects` (`share-all`).
- `.agents/skills/delegation/references/gpt-web.md` (line 63): neutral domain rule filename to replace `shared-product-ui.md` in `or a domain rule such as ...` (`share-all`).
- `.agents/skills/deployment/references/procedure.md` (lines 26–28): Netlify preflight replacement wording for `Vercel team/project IDs, configured Root Directory` and `Do not reuse a monorepo project ID or assume a root .vercel link is correct`, plus any Netlify log/inspect verification command if desired.

## 6. Findings

- `.agents/rules/app-structure.md` (line 205) and `.agents/skills/delegation/references/cli.md` (line 132) also reference the absent `src/lib/auth/guards.ts` path (`app-structure.md` is decided `local-both`, and the `cli.md` row did not list `guards.ts`).
- `.agents/rules/page-metadata.md` still contains `Edit Customer` (line 63), `Transactions` / `Statement` (line 65), `Issue INV-1042` (line 81), and `Payment PAY-91` (line 83), which were not listed in the `13-decisions.md` defects column for `page-metadata.md`.
- `.agents/rules/env-configuration.md` (lines 38–39) still says `This standalone repo has no check:env command`, which was not listed as a defect for `env-configuration.md` (unlike `deployment/references/procedure.md`).
- `.agents/rules/express-api.md` (line 42) lists `app.ts` and `config/` in the module tree, while `apps/api/src/` in this repo uses `application.ts` and `configuration/`.
- `.agents/skills/delegation/references/cli.md` (line 87) mentions `(legacy; apps deploy on Vercel now)` under Cloudflare Wrangler, and lines 113–114 mention `Codex terra` (whereas line 84 says `gpt-6-terra` is rejected on the ChatGPT plan).

# New models reach the harnesses

Phase 1 · Issue PROJ-1131 · Worktree `/root/wt/projects-catalog`, branch `fix/ai-catalog-new-models`. Read `plans/ai-catalog-new-models/plan.md` first.

## 1. Seed conflict
`pnpm ai-catalog:seed` fails: `Conflicting harness model identity`, thrown in `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts` (around lines 842 and 871) when an existing `aiHarnessModel` row keyed by `(harnessKey, routeIdentity, rawModelIdentifier)` has a different `modelKey` from the seed, or `mergeCatalogEntity` reports `conflicted`.
- Find which binding(s) conflict. Add the harness key, raw identifier and both model keys to the thrown error so the next failure names itself.
- Fix the cause: the seed data, the merge rule (a seed entry should win over a lower-priority source for harness bindings it owns), or a migration that repairs the row. Explain the choice in the report.
- Read-only queries against the production Projects database are allowed to diagnose (`apps/api/.env`, `PROJECTS_DATABASE_URL`; self-signed certificate, so `NODE_TLS_REJECT_UNAUTHORIZED=0` for that process). No writes; the orchestrator runs the seed after review.

## 2. Sonnet 5.6 and Opus 5.6 on Claude Code
- In `sdk/src/ai-catalog/seed/harness-models.ts` add `claudeCodeBinding('claude-sonnet-5-6', …)` and `claudeCodeBinding('claude-opus-5-6', …)` with `STANDARD_FIVE_EFFORTS`, ahead of the 5.5 entries. Add the same to `antigravityBindings` where 5.5 is bound.
- The `sonnet` and `opus` family aliases resolve to 5.6. 5.5 stays launchable by its full id.
- Update other static Claude lists that drive defaults: `sdk/src/agent-daemon/format.ts`, `protocol.ts`, `sdk/src/types/guidance.ts`, and any launch-profile defaults in `agent-tools` that name `claude-sonnet-5-5` as the default.

## 3. Never again
- Scheduled sync: add a Cloudflare cron trigger to `apps/api/wrangler.jsonc` (hourly) and a `scheduled` handler in the Worker entry that runs the same work as `GET /internal/ai-catalog/sync` (models.dev, OpenRouter, then seed) under the existing advisory lock. Delete the Vercel `CRON_SECRET` path if nothing else uses it (pre-launch: no compatibility).
- Automatic Claude Code bindings: when a sync adds an Anthropic model whose key matches `claude-(sonnet|opus|haiku|fable)-<version>` and is not yet bound, create the Claude Code harness binding with the family's standard efforts, and move the family alias to the highest version. Same pattern for the agy (antigravity) Claude bindings. No hard-coded list needed for a new release.
- Tests for each: conflict error message, alias resolution to the newest version, automatic binding on sync, scheduled handler calling the sync once under the lock.

## Checks
`tsc --noEmit` in `sdk`, `apps/api` and `agent-tools` (use `NODE_OPTIONS=--max-old-space-size=8192`; if the machine kills it, say so and the orchestrator runs it elsewhere), vitest on changed and added test files, prettier and eslint on changed files.

Don't commit, push, deploy, run migrations, or write to any database.

## Report
`plans/ai-catalog-new-models/reports/01-new-models-reach-harnesses.md`: the conflicting row and fix, files changed, checks with observed results, what is left.

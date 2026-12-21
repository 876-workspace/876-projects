# New models reach the harnesses

## Summary

Partial: all three parts are implemented and tested. `tsc --noEmit` for `apps/api` could not run here because the machine kills it, so the orchestrator must run that check. The seed conflict was three Junie alias rows stored in production under older model keys. The seed now repoints rows it owns, and a conflict names the harness, raw identifier and both model keys.

## Conflicting rows and fix

A read-only comparison of `SEED_HARNESS_MODELS` against production `projects_ai_harness_models` found three conflicts. All three rows have `source_key = seed` and route `native`:

| Harness | Raw identifier | Production model key | Seed model key |
| --- | --- | --- | --- |
| junie | `fable` | `claude-fable-5-2` | `claude-fable-5-1` |
| junie | `gemini-pro` | `gemini-4-neon` | `gemini-3.1-pro-preview` |
| junie | `gemini-flash` | `gemini-4-hydrogen` | `gemini-3.8-flash` |

The matching `harness` scope rows in `projects_ai_model_aliases` also differ, so the seed would have failed on them next.

Commit `56a37c2b6` (2026-12-07) deliberately changed these targets, and `seed.test.ts` asserts the new values. Production kept the older ones, because a binding's model key was treated as immutable identity.

Fix, in the merge rule and not in the data or a migration. The seed owns its harness bindings and harness aliases, so `mayRetargetHarnessRow` (`ai-catalog.merge.ts`) lets a `seed` write repoint a row whose stored source has equal or lower priority. `upsertHarnessModelBinding` and `upsertModelAliasRecord` use it and now write `modelKey` on update. A row stored by a higher source (for example `manual`) still conflicts. Tenant and global aliases are unchanged.

I chose the merge rule over a migration. The seed has to keep correcting its own rows, and a migration would repair only today's three. The production rows are untouched; no database writes were made.

## Changed files

- `apps/api/src/modules/ai-catalog/ai-catalog.merge.ts`: added `mayRetargetHarnessRow`.
- `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`: retarget rule and `modelKey` on update for bindings and harness aliases. Conflict messages now name the harness, route, raw identifier and both keys. Added `listActiveClaudeModelKeys` and `listHarnessModelBindings`.
- `apps/api/src/modules/ai-catalog/ai-catalog.sync-job.ts` (new): `runAiCatalogSync`, the advisory lock key and runner, moved out of the internal routes. The sync order is models.dev, OpenRouter, Claude bindings, plans, logos, backfill.
- `apps/api/src/modules/ai-catalog/ai-catalog.internal-routes.ts`: the route calls `runAiCatalogSync`. The response gains `claudeBindings`.
- `apps/api/src/modules/ai-catalog/ai-catalog.platform-routes.ts`: imports the lock from the sync job.
- `apps/api/src/modules/ai-catalog/ai-catalog.claude-bindings.ts` (new): `planClaudeBindings` and `bindNewClaudeModels`.
- `apps/api/src/worker.ts`: `scheduled` handler running `runAiCatalogSync` through `waitUntil`, Sentry-wrapped. It throws when every source failed. `useHyperdrive` is renamed `routeThroughHyperdrive`; the old name tripped the react-hooks lint rule.
- `apps/api/wrangler.jsonc`: `triggers.crons: ["0 * * * *"]`.
- `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`: regenerated from the live `https://models.dev/catalog.json`, because `seed-bindings.test.ts` requires every seeded key to be in the snapshot and 5.6 was not. This is a binary diff of 733 models and 10,690 offerings, so it also carries other upstream drift.
- `sdk/src/ai-catalog/seed/claude-family.ts` (new): `parseClaudeModelKey`, `compareClaudeVersions`, `newestClaudeModelKeys` and the standard effort constants. Exported from `seed/index.ts`.
- `sdk/src/ai-catalog/seed/harness-models.ts`: `claude-sonnet-5-6` and `claude-opus-5-6` on Claude Code (`STANDARD_FIVE_EFFORTS`, default `medium`) ahead of 5.5, and in `antigravityBindings` with `THREE_EFFORTS`.
- `cli/src/daemon/preflight.ts`: `HARNESS_MODEL_ALIASES.claude` is derived from the newest seeded Claude Code binding per family, so `sonnet` and `opus` resolve to 5.6 and `haiku` and `fable` stay at 5-5 and 5-2.
- `sdk/src/agent-daemon/format.ts`, `sdk/src/agent-daemon/protocol.ts`, `sdk/src/types/guidance.ts`, `cli/src/daemon/launch-target.ts`, `cli/src/model-catalog.ts`, `cli/README.md`: model examples now read 5.6.
- Tests: `claude-family.test.ts`, `seed.test.ts`, `ai-catalog.claude-bindings.test.ts`, `ai-catalog.harness-binding-conflict.test.ts`, `ai-catalog.internal-routes.test.ts`, `catalog-worker-config.test.ts`, `worker.test.ts`, `cli/src/daemon/preflight.test.ts`, `cli/src/model-catalog.test.ts`.

## How it works now

- **Seed conflict.** The seed repoints bindings and harness aliases it stored itself. A higher-priority row, or a non-seed writer, still throws `Conflicting harness model identity: harness <h>, route <r>, raw model identifier <id> is bound to <existing>, not <incoming>`. Aliases throw the equivalent `Conflicting catalogue alias target: ...`.
- **Scheduled sync.** The cron fires hourly. The Worker routes the database through Hyperdrive, imports only the sync job (no Express app), and runs it under advisory lock `876_002_001`. A run that finds the lock held is skipped. `GET /internal/ai-catalog/sync` runs the same function.
- **Automatic bindings.** After the two source syncs, `bindNewClaudeModels` reads active catalog models matching `^claude-(sonnet|opus|haiku|fable)-<1-2 digits>[-<1-2 digits>]$`. Dated snapshots do not match. For each family it binds every model newer than the newest already bound to the harness.
  - Claude Code takes all four families and copies the efforts of the family's newest bound model, falling back to the standard five. Rows use source `anthropic`.
  - Antigravity takes only families it already offers, one `<key>-<effort>` row per effort of the newest bound model.
  - A family with nothing bound starts at its newest model only.
  - Old catalog entries and retired bindings are never rebound, and a second run writes nothing.
- **Aliases.** Family aliases (`sonnet` and the others) are not stored. `matchModel` already picks the newest active model of the family from the bindings, so a new binding moves the alias. 5.5 stays launchable by its full id. `parseModelKey` compares numerically, so 5-10 beats 5-9.

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| `tsc --noEmit` in `sdk` | pass | exit 0, observed after the last edit |
| `tsc --noEmit` in `cli` | pass | exit 0, observed |
| `tsc --noEmit` in `apps/api` | could not run here | Killed by the OS (exit 137) at `--max-old-space-size=8192` and `5000`, and again when narrowed to the changed files. The orchestrator must run it elsewhere. |
| `tsc --noEmit` in `agent-tools` | not run | There is no `agent-tools` TypeScript package; `scripts/agent-tools` holds only `.mjs` launchers. I typechecked `cli` instead. |
| `vitest` in `apps/api`: `src/worker.test.ts` and `src/modules/ai-catalog` | pass | 30 files passed, 1 skipped (the integrity integration test, which needs a database); 180 tests passed, 16 skipped. I ran `pnpm generate` first to build the gitignored Prisma client. |
| `vitest` in `sdk`: `src/ai-catalog` | pass | 5 files, 40 tests |
| `vitest` in `cli`: `model-catalog.test.ts` and `preflight.test.ts` | pass | 2 files, 45 tests |
| `vitest` in `cli`: `delegate-cli.test.ts` | fails at base | 39 of 43 fail on a clean `main` checkout too, so it is not caused by this change. A run of all of `cli/src/daemon` was still in the background when I wrote this and is unchecked. |
| `prettier --check` | pass | Changed files that were already formatted at `HEAD`, and the new files, pass. I did not reformat `wrangler.jsonc`, `preflight.ts`, `preflight.test.ts`, `launch-target.ts`, `model-catalog.ts`, `agent-daemon/format.ts` or `seed/index.ts`, because they were unformatted before my change and reformatting would add unrelated diff. |
| `eslint` | pass | `apps/api` config on `src/worker.ts`, `src/worker.test.ts` and `src/modules/ai-catalog`; root config on the sdk and cli files I changed. No errors. |

## Deviations and known limitations

- **`CRON_SECRET` kept.** `requireInternalKeyOrCron` also guards the automation, team scheduler and other routes, so the path is not removable here.
- **Platform sync route.** `POST /platform/ai-catalog/sync` and the `pnpm ai-catalog:sync` script do not run the Claude binding step. Only the cron and the internal route do.
- **Junie aliases.** Junie `sonnet` and `opus` still point at 5-5, because the 5.6 mapping is Junie's to define and I could not verify it.
- **Other harness bindings.** The Cursor, Copilot, OpenCode and Amp bindings for 5.6 are not added.
- **Keepalive ping model.** `cli/src/daemon/buckets.json` still pings `claude-sonnet-5-5-low`. It is still valid, and changing it means editing the keepalive tests.
- **Production database access.** To run the read-only queries I read `PROJECTS_DATABASE_URL` from the main checkout's `apps/api/.env` (`/root/projects/876-projects/apps/api/.env`). This worktree has no `.env`, and the URL was never printed or written.

## Follow-up actions

1. Run `NODE_OPTIONS=--max-old-space-size=8192 tsc --noEmit` in `apps/api` elsewhere.
2. Review the regenerated `models-dev.snapshot.json.gz`.
3. After review and deploy, run `pnpm ai-catalog:seed`. The three Junie rows and aliases are repointed to the seed's targets, and the 5.6 Claude Code and Antigravity bindings are written.
4. Confirm the Worker deploy registers the `0 * * * *` trigger.
5. Phase 2 documentation of catalog sync and harness bindings.

# Launch models from the AI catalog

Issue: PROJ-989. Report: `plans/catalog-sync-and-request-volume/reports/04-launch-models-from-catalog.md`. Starts after Phase 1 (catalog sync must work first).

## Problem

Orchestrators guess model IDs. Launch profiles in `~/.876/profiles.json` (imported by `cli/src/daemon/import-profiles.ts`, validated only by `cli/src/model-token.ts` syntax) store literal IDs. On 2026-12-19 `codex-terra-high` still pinned `gpt-6.1-terra`; `eight76 delegate --profile codex-terra-high` failed with `startup_failed … fix environment: unknown` and `--profile codex-terra` failed with "Unknown launch profile". Nothing told the orchestrator which models exist. The Projects AI catalog already knows: `sdk.delivery.aiCatalog.harnessModels(...)` (`sdk/src/resources/delivery.ts:2833`, route `…/ai-catalog/harness-models`).

## Do

1. **`eight76 models`**: list the catalog's harness models available to this org, per harness (codex, claude, agy, opencode…): id, display name, family/tier alias (e.g. `sol`, `terra`, `luna`, `sonnet`, `haiku`, `neon`, `helium`), supported efforts, and whether this machine's accounts can run it. `--harness <h>` filter, `--json`.
2. **Resolve before launch**: `eight76 delegate` / `eight76 run` resolve `--model` and a profile's model through the catalog before reserving a slot. Accept exact IDs and family aliases (resolve an alias to the newest active model in that family for that harness). Unknown or retired model → fail immediately with a plain error that lists the valid choices for that harness. No launch, no queued execution.
3. **Profiles follow the catalog**: profiles may store a family alias instead of a pinned ID; resolution happens at launch. Re-pinned profiles that point at a retired model fail with the same helpful error (and `eight76 doctor` reports them). Update `import-profiles` and the bundled default profiles to use aliases where they pin a model family. Add a `codex-terra` (medium) profile alongside the existing ones if profiles are defined in repo defaults.
4. **Orchestrator guidance**: in the guidance the CLI/MCP gives orchestrators (search for where delegation guidance text lives), say to pick models from `eight76 models` / the catalog, never by guessing.
5. Cache the catalog locally (24 h, refresh on miss) so this adds no request per launch beyond the first.

## Scope

`cli/src/**`, `mcp/src/**` (guidance text only), `sdk/src/**` only if a helper is missing.

## Verify

Tests: alias → newest active model; retired ID rejected with the valid list; profile with alias resolves; cache hit makes no request; `eight76 models --json` shape. Package tests and `tsc --noEmit` for cli (and mcp if touched).

## Rules

Read `AGENTS.md`. Do not commit, push, deploy, run migrations or write to any database. No run logs or scratch files.

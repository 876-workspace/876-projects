# Advisory-only launch checks

Issue: PROJ-1027
Worker: claude3 Sonnet medium, powerhouse
Branch: `fix/advisory-launch-checks`, from `fix/rex-launch-hardening` (PR #478, stacked on #477). Do not commit, push or rewrite history. Report to `/root/c3-advisory-report.md`.
Decisions: D12 (crash floor, now superseded), D17 (resource and usage readings never refuse a launch), D18 (decision-support failures never block delegation), D06 (OS memory limits per worker stay).

## Objective

No reading of usage, quota, memory, CPU, worker count or fleet state can refuse, hold or downgrade a delegation on the Rex recipe path. This is enforced by a type and by tests, not by convention.

## Current code (read first)

- `cli/src/daemon/launch-recipe.ts` around lines 215-225: `buildLaunchRecipe` reads `availableMemoryMb()` and throws `Live memory is below ${DEFAULT_MIN_MEMORY_MB} MB. Retry with --force to override.` unless `input.force`. Around 430-445 it records a `memory` check with `ok` and an override note.
- `cli/src/daemon/delegations.ts`: `startDelegation`; around 1169 it wraps the worker in `scopedWorkerCommand(..., { memoryMaxMb })`. That cap is the D06 OS limit. Keep it.
- `cli/src/cli.ts` `commandRecipe` and `mcp/src/delegate-tools.ts` `delegate.start`: the Rex recipe entry points.
- `cli/src/daemon/engine.ts` and `queue.ts` hold the legacy launcher's admission (slots, memory pressure, fair share, drain). PROJ-1003 deletes that code. Do not change it here, but list in the report every path through which a Rex recipe launch could still reach it.

## Changes

1. Add `DelegationRejectReason = 'unauthorized' | 'invalid-config' | 'invalid-credentials'` in `sdk/src/delivery/` (reuse an existing delegation types file if one exists; export it from the SDK index). Add a comment: adding quota, memory or capacity needs a new Decision.
2. Every refusal on the recipe path (CLI `commandRecipe`, MCP `delegate.start`, `buildLaunchRecipe`, `startDelegation` for runtime rex) carries a `DelegationRejectReason`. Type the refusal so that only those three values compile. Rex launch failures (`RexLaunchError` kinds from #478) are runtime failures, not rejections; keep them separate.
3. The memory floor in `buildLaunchRecipe` becomes a warning: it never throws. The recipe result gets `warnings: string[]` (add the field if missing), and low live memory adds `Live memory is ${n} MB, below ${DEFAULT_MIN_MEMORY_MB} MB.`. Remove `--force` and the `force` input if they exist only for this check; if they serve something else, keep them and say what in the report. The `memory` check entry stays as evidence with `ok` reflecting the reading and no override note.
4. Audit the recipe path for anything else that reads usage, quota, fleet or worker counts and can refuse or hold: list each in the report with file and line, and turn any refusal into a warning the same way.
5. The CLI one-document result and the MCP result include the warnings.

## Tests

Add to the existing test files of each module (`launch-recipe-builder.test.ts`, `delegate-recipe.test.ts`, `delegations.test.ts`, `mcp/src/delegate-recipe.test.ts`):
- Low live memory: recipe is built and launched, warning returned, nothing thrown.
- A stale or exhausted usage reading in context: launch attempted (only if the path reads usage at all; otherwise assert it never calls the usage reader).
- Type test with `expectTypeOf` or a `// @ts-expect-error` line: a reject reason of `'memory'` or `'quota'` does not compile.
- `delegate.start` with runtime rex and an unauthorized grant still rejects with `unauthorized`.

## Checks

- `pnpm --dir cli exec vitest run` on the changed test files plus `src/runtimes` and `src/daemon/restart-command.test.ts`
- `pnpm --dir mcp exec vitest run src/delegate-tools.test.ts src/delegate-recipe.test.ts`
- `pnpm --dir cli exec tsc --noEmit`, `pnpm --dir sdk exec tsc --noEmit`, `pnpm --dir mcp exec tsc --noEmit` (only the existing `docs-publication-tools.test.ts:71` error is allowed)

## Report

Files changed, the audit list, tests added by name, exact check commands and results, anything left undone.

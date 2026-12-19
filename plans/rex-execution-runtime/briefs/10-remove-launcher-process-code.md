# Remove the launcher's process code

Issue: PROJ-1003
Repository: 876-projects, branch `refactor/remove-launcher-process-code` from `main` after Phase 6's decision to proceed. Do not commit.
Decisions: D01, D12, D14.

## Objective

Delete the parts of the daemon that Rex and recipes replaced, keeping helpers, the forwarder and the T3 path.

## Remove

- The launch queue and admission: `Engine.previewAdmission`, `admitQueued`, slot and fair-share holds, memory-pressure holds, and the `INSUFFICIENT_MEMORY`, `MEMORY_PRESSURE`, `FAIR_SHARE` hold reasons and their UI strings.
- Spawning and supervision for managed workers: `spawnManaged`, `managedCommandWithExitFile`, pid registry scanning (`scanPidRegistry`), startup confirmation (`launch-confirmation.ts`) and `startup.unconfirmed`.
- `eight76 run --attach` tmux path.
- Offline launches (`offline-*` executions with standard access).

## Keep

`eight76 models`, `usage`, `fleet`, `recipe`, `wait`, `children`, `cancel` (through Rex or T3), `delegate`, `doctor`; the forwarder and outbox; the T3 runtime; hooks.

Search every caller before deleting (`rg`), delete tests of removed code, and add no compatibility shims (pre-launch rule).

## Tests

`pnpm --filter @876/agent-runtime test`, `pnpm --filter @876/projects-mcp test`, the API tests that reference removed hold reasons, `pnpm typecheck`.

## Report

Files removed, lines removed, callers changed, test output, and any Issue that this phase closes (PROJ-109, PROJ-112 and launch-hold bugs).

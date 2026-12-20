# Attempt numbers repeat and restart within one session: report

Issue: PROJ-1082. Branch: `fix/proj-1082-attempt-numbers-repeat-and-res`. Pull request: https://github.com/876-workspace/876-projects/pull/507 (into `main`).

## Summary

The session tree attached the whole Run's attempts to roots and the whole Brief's attempts to workers. Sessions now get only their own Execution's attempts, numbered by the runtime binding's restart count. The cross-Execution history the live view needs for relaunches moved to `runAttempts` on roots, and the live view reads it there.

## Changed files

- `apps/api/src/modules/agent-sessions/agent-session.service.ts` (`executionAttempts`, attach), `agent-session.service.test.ts`
- `sdk/src/types/agent-sessions.ts` (`runAttempts`, attempts doc)
- `src/features/agents/presence/adapter.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/` | 208 passed |
| `pnpm exec vitest run --config vitest.config.ts src/features/agents/presence` | 220 passed |
| `pnpm --filter @876/projects typecheck` | passed |
| `pnpm exec tsc --noEmit` | passed |
| `pnpm --filter @876/projects-api typecheck` | 273 errors, identical to `main` |
| `pnpm check:architecture` | passed |

## Deviations

- Added `runAttempts` instead of dropping cross-Execution history, because the live view's relaunch dimming and "replaced by" links depend on it.

## Left undone

- Per-restart outcomes for earlier attempts (the binding keeps only the latest restart reason).

# Live view activity contradicts the session state: report

Issue: PROJ-1083. Branch: `fix/proj-1083-live-view-activity-contradicts`. Pull request: https://github.com/876-workspace/876-projects/pull/508 (into `main`).

## Summary

`liveActivity` in the session mapper now decides the activity line on read: none for ended sessions, the runtime's current tool when it started after the stored line, and nothing (unknown) when a stored waiting line is contradicted by later work. The stored columns are kept for history and the failed-launch check.

## Changed files

- `apps/api/src/modules/agent-sessions/agent-session.mapper.ts`
- `apps/api/src/modules/agent-sessions/agent-session.mapper.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/` | 211 passed |
| `pnpm --filter @876/projects-api typecheck` | 273 errors, identical to `main` |
| `pnpm check:architecture` | passed |

## Deviations

- Ending does not erase the stored activity columns: the failed-launch classifier reads them, so the clear happens on read instead.

## Left undone

- Workers without any runtime observer still rely on hook lines.

# Same Claude Code session listed as several Executions: report

Issue: PROJ-1085. Branch: `fix/proj-1085-same-claude-code-session-liste`. Pull request: https://github.com/876-workspace/876-projects/pull/510 (into `main`).

## Summary

Executions of the same agent (same `nativeRef`, or the same task or Brief relaunched under the same parent) are now linked: earlier ones carry `replacedBy`, leave the running set, and idle copies drop out of the live list. Ended copies stay as history.

## Changed files

- `apps/api/src/modules/agent-sessions/agent-session.mapper.ts` (`replacements`), `agent-session.mapper.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.ts` (running set, `withoutReplacedCopies`), `agent-session.service.test.ts`
- `sdk/src/types/agent-sessions.ts` (`replacedBy`)

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/` | 211 passed |
| `pnpm --filter @876/projects typecheck`, `pnpm exec tsc --noEmit` | passed |
| `pnpm --filter @876/projects-api typecheck` | 273 errors, identical to `main` |
| `pnpm check:architecture` | passed |

## Deviations

- Implemented on the read side (the tree), so existing duplicate rows are linked without a migration.

## Left undone

- Root cause of a hook creating a second Execution for one sub-agent was not reproduced; the server now lists such copies once.

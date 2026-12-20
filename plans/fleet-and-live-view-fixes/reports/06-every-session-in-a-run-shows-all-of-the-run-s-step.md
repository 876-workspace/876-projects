# Every session in a Run shows all of the Run's steps as planned: report

Issue: PROJ-1084. Branch: `fix/proj-1084-every-session-in-a-run-shows-a`. Pull request: https://github.com/876-workspace/876-projects/pull/509 (into `main`).

## Summary

The live list no longer carries Run steps at all. Worker sessions resolve their own step through their Brief when their own step id is unset, and that step's status follows the worker on read. The live view's unused `runSteps` field is removed.

## Changed files

- `apps/api/src/modules/agent-sessions/agent-session.mapper.ts` (`sessionRunSteps`, Brief `stepId` select), `agent-session.mapper.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.ts` (`withoutRunSteps`), `agent-session.service.test.ts`
- `src/features/agents/presence/adapter.ts`, `src/features/agents/presence/types.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/` | 212 passed |
| `pnpm exec vitest run --config vitest.config.ts src/features/agents/presence` | 220 passed |
| `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools.test.ts` | 34 passed, 1 failed (same as `main`) |
| `pnpm exec tsc --noEmit`, `pnpm --filter @876/projects typecheck` | passed |
| `pnpm --filter @876/projects-api typecheck` | 273 errors, identical to `main` |
| `pnpm check:architecture` | passed |

## Deviations

- Step status for the root's plan is not derived from PR state: no record links a PR to a step.

## Left undone

- Stored step status still moves only on terminal Briefs; a write-side "running" transition when a worker joins a Brief is left for the Run page work.

# Hook-started sessions have no harness: report

Issue: PROJ-1089. Branch: `fix/proj-1089-hook-started-sessions-have-no`. Pull request: https://github.com/876-workspace/876-projects/pull/505 (into `main`).

## Summary

The hook already sends harness, model and effort on start and on model or effort change. The sessions showing "Unknown harness" were reaching the server without one: calling sessions that `delegate` opens named a harness only when the hook had exported `PROJECTS_PARENT_SESSION`, and the server never read the harness from a session's ref. Now the server fills the harness from `nativeRef`, calling sessions derive harness and ref from the harness's own environment variables, and environment harness detection has one owner in the SDK.

## Changed files

- `apps/api/src/modules/agent-sessions/agent-session.service.ts`, `agent-session.service.test.ts`
- `sdk/src/agent-lineage.ts`, `sdk/src/agent-lineage.test.ts`
- `cli/src/daemon/run-command.ts`, `cli/src/daemon/run-command.test.ts`
- `mcp/src/client-identity.ts`, `mcp/src/work-session.ts`, `mcp/src/agent-session-tools.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/` | passed |
| `pnpm --filter @876/projects exec vitest run src/agent-lineage.test.ts` | 18 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/run-command.test.ts src/integration/` (CI-like env) | 242 passed, 6 failed (same as `main`) |
| `pnpm --filter @876/projects-mcp exec vitest run` (client-identity, work-session, agent-session-tools) | 53 passed, 1 failed (same as `main`) |
| typecheck: projects, projects-mcp, agent-runtime | passed |
| typecheck: projects-api | 273 errors, identical to `main` |
| `pnpm check:architecture` | passed |

## Deviations

- Display through the AI catalog was not changed; the pages already resolve the model through `ModelName`, and the harness label stays the raw key.

## Left undone

- Backfilling existing Executions that have no `harnessKey`.
- Live verification against a remote-control conversation.

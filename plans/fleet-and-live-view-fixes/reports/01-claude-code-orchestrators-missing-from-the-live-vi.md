# Claude Code orchestrators missing from the live view: report

Issue: PROJ-1080. Branch: `fix/proj-1080-claude-code-orchestrators-miss`. Pull request: https://github.com/876-workspace/876-projects/pull/504 (into `main`).

## Summary

- Hook-started conversations (remote-control, terminal, desktop) with no parent and no launcher now start with `role: orchestrator`. The server already promotes a root to orchestrator when a child attaches and the fleet board already counts orchestrator-role Executions, so all three views now read the same role from the start.
- The session list loads every missing ancestor of the rows it lists (`withAncestors`, up to 8 hops). Before, a live worker whose calling session or orchestrator ended before the ended-session window fell back to the Run's first root or was dropped, which produced the loose top-level rows in the Brief.
- `session.list` text output now renders the tree: indentation by depth, part (orchestrator or worker), harness, model, effort, machine and parent id.

## Changed files

- `cli/src/integration/hook-run.ts`, `cli/src/integration/hook-root-role.test.ts`, `cli/src/integration/integration.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`, `agent-session.repository.test.ts`, `agent-session.service.ts`, `agent-session.service.test.ts`
- `mcp/src/agent-session-tools.ts`, `mcp/src/agent-session-tools.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/integration/` | 197 passed, 6 failed (same 6 fail on `main`) |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/` | 211 passed |
| `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools.test.ts` | 35 passed, 1 failed (also fails on `main`) |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm --filter @876/projects-mcp typecheck` | passed |
| `pnpm --filter @876/projects-api typecheck` | 273 errors, identical to `main`; none added |
| `pnpm check:architecture` | passed |

## Deviations

- The repository's AGENTS.md names `raheemja/876-projects` as the source of truth; the owner asked for `876-workspace/876-projects`, where this plan branch lives, so the pull request is there.
- The branch carries the Issue key because the Brief names it.

## Left undone

- Ending a conversation that dies without a SessionEnd hook within one heartbeat interval: left to the existing reconcile.
- Calling sessions created by `delegate` still count as orchestrators on the board until PROJ-1081 lands.
- No live verification on hz-main.

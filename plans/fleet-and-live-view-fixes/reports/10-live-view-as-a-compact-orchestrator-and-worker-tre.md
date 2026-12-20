# Live view as a compact orchestrator and worker tree: report

Issue: PROJ-1086. Branch: `fix/proj-1086-live-view-as-a-compact-orchest`. Pull request: https://github.com/876-workspace/876-projects/pull/513 (into `main`).

## Summary

Added one projection, `toLiveView` in the SDK, and served it through the API (`agent-sessions/live`, mine and team scopes, machine filter), the SDK (`agentSessions.live`), the CLI (`eight76 live`) and MCP (`session.live`). Rows carry only what the live view shows; machine, account and runtime are redacted for other members unless the caller is an owner or admin.

## Changed files

- `sdk/src/live-view.ts`, `sdk/src/live-view.test.ts`, `sdk/src/index.ts`, `sdk/src/resources/agent-sessions.ts`, `sdk/src/types/agent-sessions.ts`
- `apps/api/src/modules/agent-sessions/agent-session.{controller,routes,service,mapper}.ts`, `agent-session.service.test.ts`
- `cli/src/live-command.ts`, `cli/src/live-command.test.ts`, `cli/src/cli.ts`
- `mcp/src/agent-session-tools.ts`, `agent-session-tools.test.ts`, `feature-policy.ts`, `tool-policy.ts`, `operations/catalog.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/live-view.test.ts` | 4 passed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/` | 209 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/live-command.test.ts src/cli.test.ts src/bin.test.ts` | passed |
| `pnpm --filter @876/projects-mcp exec vitest run` | 17 failed, identical to `main` |
| typecheck: projects, projects-mcp, agent-runtime, web | passed |
| typecheck: projects-api | 273 errors, identical to `main` |
| `pnpm check:architecture` | passed |

## Deviations

- The web page keeps its current rendering; only the data projection is shared so far.

## Left undone

- Web live view on `toLiveView`.
- Catalog display names and providers for model and effort.
- Machine-owner visibility based on machine ownership records.

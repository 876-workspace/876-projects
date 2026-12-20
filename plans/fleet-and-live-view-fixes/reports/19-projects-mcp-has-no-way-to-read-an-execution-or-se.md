# Projects MCP has no way to read an Execution or search Briefs: report

Issue: PROJ-1103. Branch: `fix/proj-1103-projects-mcp-has-no-way-to-rea`. Pull request: https://github.com/876-workspace/876-projects/pull/522 (into `main`).

## Summary

Added MCP `execution.get` and CLI `eight76 executions show`, both using a shared SDK formatter (`describeExecution`). `plan.get` accepts a slug, and `brief.list` accepts a Plan slug with a title or key filter. `delegation.get` with a task id returns the one record or a not-found error.

## Changed files

- `sdk/src/execution-summary.ts` (new), `sdk/src/index.ts`
- `mcp/src/agent-session-tools.ts` (`execution.get`), `mcp/src/operations/catalog.ts`, `mcp/src/tool-policy.ts`
- `mcp/src/plan-lookup.ts` (new), `mcp/src/planning-tools.ts` (`plan.get` by slug)
- `mcp/src/schemas.ts`, `mcp/src/handlers.ts` (`brief.list` by Plan and `q`)
- `mcp/src/delegate-tools.ts` (`delegation.get`)
- `cli/src/executions-command.ts` (new), `cli/src/cli.ts`
- `mcp/src/execution-read-tools.test.ts`, `cli/src/executions-command.test.ts` (new)

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects-mcp exec vitest run src/execution-read-tools.test.ts` | 4 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/executions-command.test.ts` | 2 passed |
| `pnpm --filter @876/projects-mcp exec vitest run` | 17 failed, identical to `main` |
| `pnpm --filter @876/projects typecheck`, `@876/projects-mcp typecheck`, `@876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- Brief search is scoped to a Run or a Plan's pinned Runs, not the whole organization, because no API endpoint offers that.

## Left undone

- An organization-wide Brief search endpoint, a slug lookup in the Plans API, and an `eight76 briefs list` command.

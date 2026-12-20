# Delegated Claude workers start without the 876 MCP tools: report

Issue: PROJ-1087. Branch: `fix/proj-1087-delegated-claude-workers-start`. Pull request: https://github.com/876-workspace/876-projects/pull/511 (into `main`).

## Summary

Preflight now fixes a missing 876 MCP registration in the install's own config file instead of only warning, and `accounts map` does the same when given a config directory. The worker on a new install then reads its Brief through `projects_context` and can file its report.

## Changed files

- `cli/src/sync.ts` (`registerMcpAt`)
- `cli/src/daemon/preflight.ts` (`ensureInstallMcpTools`, used by launch preflight and the install check)
- `cli/src/daemon/accounts-command.ts` (`ensureMappedInstallMcp`)
- Tests: `cli/src/daemon/claude-profile-mcp.test.ts`, `preflight.test.ts`, `delegations.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/claude-profile-mcp.test.ts src/daemon/preflight.test.ts src/daemon/delegations.test.ts` | passed |
| `pnpm --filter @876/agent-runtime exec vitest run` (CI-like env) | only the 78 `main` failures, plus two timing tests that pass on rerun |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- Two existing tests expected the old warn-and-inline behaviour; they now expect the registration.

## Left undone

- Live verification on powerhouse with claude4.

# Codex usage readings disagree within an hour: report

Issue: PROJ-1097. Branch: `fix/proj-1097-codex-usage-readings-disagree`. Pull request: https://github.com/876-workspace/876-projects/pull/526 (into `main`).

## Summary

`eight76 fleet status` now explains each limit-reached account. It shows the reading that says so (window, time, source, machine), the last earlier reading of that window, and the Executions on that harness in between with their reported tokens (`explainLimitReached`).

## Changed files

- `cli/src/daemon/limit-explanation.ts` (new)
- `cli/src/daemon/fleet-command.ts` (`listSessions` dependency, `limitExplanations`, lines under limit-reached accounts)
- `cli/src/daemon/limit-explanation.test.ts` (new)

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/limit-explanation.test.ts src/daemon/fleet-command.test.ts` | 24 passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- Per-Execution usage is shown per harness, not per account, because Executions carry no account; the output says so.

## Left undone

- Merging the duplicate codex account records (PROJ-1046; display grouping in #525) and the usage accuracy check (PROJ-1048).
- Recording the account on each Execution so usage can be attributed exactly.

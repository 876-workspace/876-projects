# Runbook

## Roles

- **Workers** write the phases: Claude Sonnet 5.6 at high effort, on powerhouse, one checkout each, launched with `eight76 delegate --brief`. They edit and report.
- **The orchestrator** reviews each diff, commits, merges into `feature/agent-state-accuracy`, and releases the API and the tools once.

## Status

| Phase | Branch | Needs | Worker | Pull request | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | `feature/agent-state-accuracy-01-phases` | | Sonnet, claude5 | | In progress |
| 2 | `feature/agent-state-accuracy-02-outcomes` | | Sonnet, claude4 | | In progress |
| 3 | `feature/agent-state-accuracy-03-activity` | | Sonnet, claude5 | | In progress |
| 4 | `feature/agent-state-accuracy-04-reads` | | Sonnet, claude4 | | In progress |
| 5 | `feature/agent-state-accuracy-05-to-do-lists` | | Codex Sol, high | | In progress |

## Release

1. Merge the five phases, run the typechecks of `apps/api`, `cli`, `sdk` and `mcp`, and the changed tests.
2. Merge to `main`, deploy the API, let both machines rebuild their tools, and restart both daemons.
3. Check what Verification in the plan lists, then close the Issues.

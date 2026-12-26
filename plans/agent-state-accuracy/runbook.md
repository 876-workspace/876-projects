# Runbook

## Roles

- **Workers** write the phases: Claude Sonnet 5.6 at high effort, on powerhouse, one checkout each, launched with `eight76 delegate --brief`. They edit and report.
- **The orchestrator** reviews each diff, commits, merges into `feature/agent-state-accuracy`, and releases the API and the tools once.

## Status

| Phase | Branch | Needs | Worker | Pull request | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | `feature/agent-state-accuracy-01-phases` | | Sonnet, claude5 | #677 | Merged |
| 2 | `feature/agent-state-accuracy-02-outcomes` | | Sonnet, claude4 | #680 | Merged, two points in Phase 6 |
| 3 | `feature/agent-state-accuracy-03-activity` | | Sonnet, claude5 | #681 | Merged |
| 4 | `feature/agent-state-accuracy-04-reads` | | Sonnet, claude4 | #678 | Merged |
| 5 | `feature/agent-state-accuracy-05-to-do-lists` | | Codex Sol, high | #679 | Merged |
| 6 | `feature/agent-state-accuracy-06-clean-exits` | 2, 4, 5 | Codex Sol, high | #682 | Merged |
| 7 | `feature/agent-state-accuracy-07-reminders` | 4 | Codex Sol, high | #683 | Merged with Phase 8 |
| 8 | `feature/agent-state-accuracy-08-reminder-calls`, and `fix/projects-provider-reminders` in 876 | 7 | Sonnet, claude4 | #683, 876 #2218 | Merged here, the provider in 876 is open |
| 9 | `feature/agent-state-accuracy-09-service` | 3, 6 | Sonnet, claude3 | #684 | Merged |
| 10 | `feature/agent-state-accuracy-10-my-work-speed`, and `fix/work-reminder-list-time` in 876 | release | Sonnet, claude3 | | In progress |

## Release

1. Merge the seven phases, run the typechecks of `apps/api`, `cli`, `sdk` and `mcp`, and the changed tests.
2. Deploy the API first, then merge to `main`. The machines rebuild their tools from `main`, and the new tools need the field `todo_state` in the answers. Then restart both daemons and run `eight76 setup --yes --harness claude-code` on both machines.
3. Check what Verification in the plan lists, then close the Issues.

## Together with the calendar release of 876

Work from 876 `main` and this Projects release go live one right after the other: Core, the scope grant, Work with its migrations, then the Projects API with its migration and a provider built from the same 876 commit, then CRM, Billing, Console and Invoice.

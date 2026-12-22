# Runbook

## Status

| Phase | Brief | Issue | Branch | Worker | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | 01 | PROJ-1046 | feature/ai-usage-ring-01-account-identity | Claude Duet | Not started |
| 2 | 02 | PROJ-1096 | feature/ai-usage-ring-02-sign-in-refusals | Claude Duet | Not started |
| 3 | 03 | PROJ-1178 | feature/ai-usage-ring-03-daemon-restart | Claude Duet | Not started |
| 4 | 04 | PROJ-1177 | feature/ai-usage-ring-04-accounts-read | Claude Duet | Not started |
| 5 | 05 | PROJ-1176 | feature/ai-usage-ring-05-ring-states | Claude Duet | Not started |
| 6 | 06 | PROJ-1179 | feature/ai-usage-ring-06-sheet-design | Claude Duet | Not started |
| 7 | 07 | PROJ-1180 | None | Docs worker | After the deploy |

## Branches

- Integration branch: `feature/ai-usage-ring-reliability`.
- Phase 1 branches from it. Each later phase branches from the phase before, so work does not wait for a merge.
- Each phase opens one pull request. The first targets the integration branch; each later one targets the previous phase's branch and is retargeted when that merges.
- The orchestrator reviews the full diff, runs the Brief's commands, merges, imports the report and moves the Issue.
- One pull request goes from the integration branch to `main` when phases 1 to 6 are merged.

## Before the daemons are updated

The orchestrator does these on both machines. None has been done yet.

1. Back up `accounts.json`.
2. Compare each account's saved and computed reference. For any Antigravity account where they differ, record both, because its history restarts.
3. Remove the 12-character `accountRef` saved for claude4 on powerhouse.

## Release

1. Check with the other orchestrators who the release owner is, and hand off if it is not this session.
2. Merge to `main`, deploy once: API first, then web.
3. Rebuild the tools on both machines. Restart each daemon by hand this once, when no launch is starting, because the running build has no automatic restart. Leave other orchestrators' workers alone.
4. Retire the machine record for foxy-boxy, which was deleted on 2026-12-18.
5. Remove the two duplicate claude4 records after checking that no install uses them.
6. If an Antigravity account still has an old sign-in refusal suspending its launches, sign that install in again, and file a bug if a good read did not clear it.

## Acceptance

- `eight76 daemon status` shows the installed commit on both machines.
- The sheet lists four Claude, four Gemini, one Codex and one DeepSeek account, and OpenCode once.
- The plan names match the table in `plan.md`.
- With the summary request blocked, the ring stays, dashed or muted, and opens the sheet.
- Closing and reopening the installed phone app shows the last reading at once.
- Screenshots at 390 px and 1280 px, dark and light, are compared with the reference images.

---
title: Accurate agent state across the live view and the fleet board
---
Base: `main` at `e191579df` (2026-12-26).
Integration branch: `feature/agent-state-accuracy`
Goal: `agent-and-fleet-defect-repairs`. Plan Issue: PROJ-1442

## Summary

The live view, the fleet board, the command line and MCP read the same records, but some of those records are wrong. Finished work is recorded as failed, ended processes and old claims stay, and a plan with ten merged phases shows one. This plan repairs the records where they are written, so every reader is right without a change of its own. The queue and messages plan reads the same records, so this comes first.

## Decisions

- [Separate facts about an agent](decisions/D01-separate-facts-about-an-agent.md)

## Phases

| Phase | Name | Issue | Needs | Brief |
| --- | --- | --- | --- | --- |
| 1 | Plan phases and their Issues | PROJ-1438, PROJ-1437 | none | briefs/01-plan-phases-and-their-issues.md |
| 2 | Worker outcome, launches and claims | PROJ-1416, PROJ-1442, PROJ-1440 | none | briefs/02-worker-outcome-launches-and-claims.md |
| 3 | Current activity and observed processes | PROJ-1083, PROJ-1439 | none | briefs/03-current-activity-and-observed-processes.md |
| 4 | Own milestones and shorter My Work reads | PROJ-1441, PROJ-1443 | none | briefs/04-own-milestones-and-my-work-reads.md |
| 5 | Native to-do lists of every agent | PROJ-1444 | none | briefs/05-native-to-do-lists.md |
| 6 | Clean exits at session end and in the daemon | PROJ-1416 | 2, 4, 5 | briefs/06-clean-exits-at-session-end-and-in-the-daemon.md |
| 7 | Projects reminders on the new Work contract | PROJ-1446 | 4 | briefs/07-projects-reminders-on-the-new-work-contract.md |
| 8 | Reminder calls in the Projects provider | PROJ-1446 | 7 | briefs/08-reminder-calls-in-the-projects-provider.md |
| 9 | One agent service and passing command-line tests | PROJ-1448 | 3, 6 | briefs/09-one-agent-service-and-passing-command-line-tests.md |
| 10 | My Work without waiting for reminders | PROJ-1443 | release | briefs/10-my-work-without-waiting-for-reminders.md |

Phases 1 to 4 change different files and run at the same time. Phase 5 touches one file of Phase 3, `hook-run.ts`; the orchestrator merges Phase 3 first.

Phase 7 joined on 2026-12-26: the release of 876 Calendar needs it, and one release of Projects is better than two.

## Risks

- Phases 2 and 3 change what ends a session or a claim. A mistake there ends live work, so each Brief lists the cases that must stay open.
- Existing wrong records stay until something repairs them. Phases 1 and 2 repair them through the paths that already run, not with a script.

## Verification

1. Changed tests and the typecheck of each changed package pass.
2. After the release: `eight76 live` lists no finished session, `eight76 fleet board` lists no process missing from `/proc` and no claim of a dead session.
3. A new worker shows its tool, files and tokens while it runs (PROJ-1436), the Issue of its phase, and only its own milestones.
4. My Work answers in 0.5 seconds or less on live data.
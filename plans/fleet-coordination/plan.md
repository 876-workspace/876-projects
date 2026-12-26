# Shared machine coordination for agents

## Summary

Agents of every tool and account share two machines without seeing each other's heavy commands. A type check takes 2 to 6 GB, and hz-main has 7.7 GB. When three run at once, the kernel ends processes, and whole sessions go down with them.

This plan does three things. It keeps each heavy command inside a memory limit of its own, so that only that command can be ended. It starts heavy commands by measured memory, across accounts and tools, and it never holds one for longer than a short, set time. It lets agents see what runs and send each other messages.

All of it has one switch with the settings Off, Watch and On. Off is the default.

What was checked on 2026-12-26, in the code at `c88e3209b` and on both machines:

| Finding | Evidence |
| --- | --- |
| hz-main ended 53 processes for lack of memory from 10 to 26 December, powerhouse none | Kernel log |
| At 13:30 UTC on 26 December three type checks used about 6 GB, and two orchestrator sessions went down | Kernel log, and the processes listed a moment before |
| The type checks belonged to the service `claude4-rc`, which has no memory limit and the setting `OOMPolicy=stop`: one ended process stops the whole service | `systemctl show` |
| The guard that queues heavy commands is on the path of no running agent. Only `engine.ts` near line 2844 adds it, and `eight76 delegate` starts workers through `launch-recipe.ts` | `/proc/<pid>/environ` of three workers and eight sessions |
| The queue allows one check or test for each machine, whatever its size, and does not look at memory | `decideHeavyAdmission` and `EXCLUSIVE_HEAVY_CLASSES` in `cli/src/daemon/queue.ts` |
| Agents waited less than a second in total on 25 December in the queue of hz-main, while 16 processes were ended | `~/.876/daemon/costs.json`, kernel log |
| The daemon already sees heavy commands that did not ask, and measures the memory of each command | `ProcScanner`, `Costs` |
| A running process can be moved into a limited scope of its own, and only that process ends when it passes the limit | Test in the research |

So most parts exist. They are not connected, and the queue counts commands instead of memory.

## Decisions

- [Coordination stays in the daemon and 876 Projects](decisions/D01-place-of-coordination.md)
- [Off, Watch and On](decisions/D02-coordination-switch.md)
- [Waiting has a limit and never refuses](decisions/D03-limited-waiting.md)
- [Starting commands by measured memory](decisions/D04-starting-by-memory.md)
- [A memory limit for each heavy command](decisions/D05-memory-limit-of-a-command.md)
- [The system observes, agents do not report](decisions/D06-observed-state.md)
- [Messages between agents](decisions/D07-messages-between-agents.md)
- [Another machine is a suggestion](decisions/D08-other-machine.md)
- [Parts of the proposal left out](decisions/D09-parts-left-out.md)

## Phases

| Phase | Name | Issues | Brief |
| --- | --- | --- | --- |
| 1 | Coordination switch | PROJ-1418 | briefs/01-coordination-switch.md |
| 2 | Memory limit for each heavy command | PROJ-1419 | briefs/02-memory-limit-of-a-command.md |
| 3 | Heavy commands started by memory | PROJ-1424 | briefs/03-starting-by-memory.md |
| 4 | Guard for every agent session | PROJ-1420 | briefs/04-guard-for-every-session.md |
| 5 | Heavy commands in the background | PROJ-1421 | briefs/05-commands-in-the-background.md |
| 6 | Messages between agents | PROJ-1422 | briefs/06-messages-between-agents.md |
| 7 | Message delivery to each tool | PROJ-1423 | briefs/07-message-delivery.md |
| 8 | Suggested machine for heavy work | PROJ-1425 | briefs/08-suggested-machine.md |
| 9 | Cleanup of idle agent processes | PROJ-1426 | briefs/09-idle-process-cleanup.md |
| 10 | Queue page with waiting work and messages | PROJ-1427 | briefs/10-queue-page.md |
| 11 | Trial figures | PROJ-1428 | briefs/11-trial-figures.md |
| 12 | Machine coordination guide | PROJ-1429 | briefs/12-coordination-guide.md |

Phases 2 to 11 need Phase 1. Phase 3 needs Phase 2. Phases 4 and 5 need Phase 3. Phase 7 needs Phase 6. Phase 8 needs Phase 3. Phase 10 needs Phases 5 and 7. Phase 11 needs Phases 2 and 3. Phase 12 comes after the trial starts.

Claude Duet writes Phases 1 to 11 in the cloud. An orchestrator reviews, merges, releases, runs the trial in the runbook and writes Phase 12.

## Impact

| Area | Status | What changes |
| --- | --- | --- |
| Daemon queue, guard and process scanner | Affected | Phases 2 to 5 |
| Launch recipes and Rex | Affected | Phase 4 adds the guard to the worker's path |
| Hooks and MCP | Affected | Phases 1, 4 and 7 |
| Execution notices | Affected | Phases 6 and 7 |
| Fleet pages | Affected | Phase 10 |
| Worker slots and launch queue | Reused | They keep their limits |
| Issue claims | Not applicable | Their own switch stays as it is |
| 876 repository | Not applicable | Its scripts are recognised by the same rules |

## Risks

- **Waiting that stops work.** The owner removed an earlier version for this reason. The wait has a limit, a command runs after it, and Watch shows what On would do before anyone turns it on.
- **A limit that is too low ends a good command.** The limit comes from measured peaks with room to spare, and the message says which figure to change.
- **Another delivery changes the same files.** `feature/live-view-data` changes the hooks, `run-command.ts` and `native-worker-command.ts`. Each phase merges main first.
- **macOS and machines without systemd.** Limits need Linux and systemd. Elsewhere the queue works and the limit is left out, with one line in `eight76 doctor`.

## Acceptance criteria

- [ ] With the switch Off, no agent sees a guard, a wait or a mention of coordination.
- [ ] With the switch On, three type checks started at once on hz-main all finish, and the kernel ends no session.
- [ ] A heavy command that passes its limit ends alone, and its agent reads why.
- [ ] No command waits longer than the set time, and none is refused.
- [ ] On powerhouse, commands that fit in memory together run together.
- [ ] A heavy command that went around the guard is found and limited within ten seconds.
- [ ] A Claude orchestrator on one account sends a message to a Codex worker of another, and reads the answer.
- [ ] Nothing depends on an agent reporting that it started or finished.

## Verification

- Each phase runs the test files its Brief names and the typecheck of each package it touches.
- The orchestrator runs the live checks in the runbook on both machines, first in Watch, then in On.

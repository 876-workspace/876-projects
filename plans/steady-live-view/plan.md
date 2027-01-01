# Live view that never drops a working agent

Project: PROJ
Issue: PROJ-1733
Goal: Clearer live view cards and a steady Home

## Summary

Working agents disappear from the live view and come back, carry wrong names, and hide who had the work before. This plan repairs that, then adds what people need to follow several agents: a session panel, a history, and messages between agents that people can read.

Claude Duet writes all phases. `guidance/duet-tasks.md` has the order and the branches.

## Why agents disappear

| Cause | Where | Phase |
| --- | --- | --- |
| An untouched tab stops reading after 5 minutes, but its clock goes on and makes the last heartbeat look old | `src/features/agents/polling/use-live-snapshot.ts`, `isLiveSession` in `presence/adapter.ts` | 2 |
| The page reads 227 KB each time, so it cannot read often | `src/features/agents/agents-page.tsx` | 3 |
| Closing a Run ends every open session on it, also an orchestrator that goes on with other work | `endClosedRunExecutions` in `apps/api/src/modules/delivery/delivery.execution-sweep.ts` | 4 |
| Launching a worker for another Issue moves the orchestrator to that Issue's Run | Not traced | 4 |

All were read in the code or seen on 2027-01-01, except the last, whose effect was seen only.

## Decisions

- [Who decides that an agent is live](decisions/D01-who-decides-that-an-agent-is-live.md)
- [What happens to an orchestrator when its Run closes](decisions/D02-orchestrator-when-its-run-closes.md)
- [What a message between agents may do](decisions/D03-what-a-message-between-agents-may-do.md)
- [How the history of the live view is kept](decisions/D04-how-the-history-of-the-live-view-is-kept.md)

## Phases

| Phase | Name | Issues | Brief | Size | Needs |
| --- | --- | --- | --- | --- | --- |
| 1 | Redesigned cards on the newest main | PROJ-1700, PROJ-1717, PROJ-1707 | briefs/01-merge-of-the-redesigned-cards.md | Small | |
| 2 | Agents that stay in an untouched tab | PROJ-1733 | briefs/02-agents-that-stay-in-an-untouched-tab.md | Small | 1 |
| 3 | Agents page on the live records | PROJ-1731, PROJ-1716 | briefs/03-agents-page-on-the-live-records.md | Large | 2 |
| 4 | Orchestrators that keep their place | PROJ-1732, PROJ-1736, PROJ-1709 | briefs/04-orchestrators-that-outlive-a-run.md | Large | |
| 5 | Handovers between orchestrators | PROJ-1722 | briefs/05-handovers-between-orchestrators.md | Medium | 1, 4 |
| 6 | Session panel | PROJ-1734 | briefs/06-session-panel.md | Medium | 3 |
| 7 | True names, roles and attempts of workers | PROJ-1735, PROJ-1725, PROJ-1726, PROJ-1708, PROJ-1738 | briefs/07-true-names-roles-and-attempts-of-workers.md | Large | |
| 8 | To-do lists that stay current | PROJ-1710 | briefs/08-to-do-lists-that-stay-current.md | Medium | |
| 9 | Replay of a Run | PROJ-1723 | briefs/09-replay-of-a-run.md | Large | 5 |
| 10 | Messages between agents | PROJ-1713 | briefs/10-messages-between-agents.md | Large | 4 |
| 11 | Small repairs of Home and the first paint | PROJ-1737, PROJ-1724, PROJ-1714, PROJ-1715, PROJ-1706, PROJ-1718, PROJ-1703, PROJ-1739 | briefs/11-small-repairs-of-home-and-the-first-paint.md | Medium | 1 |

## Out of scope

- New visual design. The owner designed the cards. New parts use the same type sizes, colours and spacing.
- Copies of the databases outside their server (PROJ-1740), which needs access to the server.

## Risks

- Phase 1 conflicts with pull request 706 in the card files.
- Phases 3, 4, 5 and 9 touch `agent-session.service.ts` or `live-record.*`. `guidance/duet-tasks.md` says who changes what.
- Phase 4 must not bring back sessions that stay open for days (PROJ-1623).

## Verification

Each phase runs the checks of its Brief. Before the merge into main: an Agents tab stays open and untouched for 30 minutes beside `eight76 live --team`, and both show the same orchestrators.

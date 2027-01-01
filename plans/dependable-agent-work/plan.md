---
title: Dependable agent work
---
Base: the release of `dependable-agent-tools` on `main`.
Integration branch: `feature/dependable-agent-work`
Goal: `dependable-agent-work`. Plan Issue: PROJ-1561

## Summary

While cloud agents repaired the agent tools, they wrote down 63 faults that were there before. The orchestrator compared each with the code. The serious ones: a teammate can end a session that is not theirs, a worker can start the queued work of another session, a launch ignores denied models when a read fails, open to-dos read as done, keys of some providers stay in reports, and a worker loses its access after two hours. One of them, notices lost for a list with an invalid to-do, was repaired in the release before (`7c5f0f17a`). Phases 1 to 9 repair the others.

Phases 10 to 13 came on 2027-01-01. The owner approves a plan and its phases are delivered, and 876 still shows a draft plan with proposed Decisions. Projects must know this by itself, for an orchestrator with workers, for one agent alone and for a cloud agent. An approval becomes a record, a Decision knows its phases, the Issues drive the state of the plan, and plans that were delivered before are corrected once.

Phase 14 repairs two urgent faults that Phase 1 found: any member could stop the machine of another person, and change the access of their worker. The release waits for it.

## Decisions

- [Who may change a session](decisions/D01-who-may-change-a-session.md)
- [No launch without its rules](decisions/D02-no-launch-without-its-rules.md)
- [Open to-dos stay open in the record](decisions/D03-open-to-dos-stay-open-in-the-record.md)
- [The daemon owns a worker until it ends](decisions/D04-the-daemon-owns-a-worker-until-it-ends.md)
- [Approval of a plan](decisions/D05-approval-of-a-plan.md)
- [Decisions of delivered phases](decisions/D06-decisions-of-delivered-phases.md)
- [Issues drive the state of a plan](decisions/D07-issues-drive-the-state-of-a-plan.md)
- [Who may control a machine](decisions/D08-who-may-control-a-machine.md)

## Phases

| Phase | Name | Issues | Needs | Brief |
| --- | --- | --- | --- | --- |
| 1 | Rights over sessions and machine commands | PROJ-1551, PROJ-1604, PROJ-1556, PROJ-1559, PROJ-1605, PROJ-1606 | none | briefs/01-rights-over-sessions-and-machine-commands.md |
| 2 | True record of an ended session | PROJ-1552, PROJ-1558, PROJ-1560, PROJ-1564, PROJ-1563 | none | briefs/02-true-record-of-an-ended-session.md |
| 3 | True answers about sessions and plans | PROJ-1562, PROJ-1565, PROJ-1569, PROJ-1568, PROJ-1567, PROJ-1622, PROJ-1623, PROJ-1626 | none | briefs/03-true-answers-about-sessions-and-plans.md |
| 4 | Launch rules that hold | PROJ-1554, PROJ-1555 | none | briefs/04-launch-rules-that-hold.md |
| 5 | Access and time limits of workers | PROJ-1557, PROJ-1572, PROJ-1566, PROJ-1573, PROJ-1570, PROJ-1571, PROJ-1576, PROJ-1575, PROJ-1607, PROJ-1608, PROJ-1609 | none | briefs/05-access-and-time-limits-of-workers.md |
| 6 | Reports and secrets of workers | PROJ-1553, PROJ-1574, PROJ-1577, PROJ-1580, PROJ-1579, PROJ-1578, PROJ-1581, PROJ-1602, PROJ-1584, PROJ-1613 | none | briefs/06-reports-and-secrets-of-workers.md |
| 7 | Safe setup and working checks | PROJ-1583, PROJ-1582, PROJ-1585, PROJ-1588, PROJ-1587, PROJ-1589, PROJ-1592, PROJ-1610, PROJ-1611, PROJ-1612 | none | briefs/07-safe-setup-and-working-checks.md |
| 8 | Tool answers and repository checks | PROJ-1591, PROJ-1590, PROJ-1594, PROJ-1596, PROJ-1595, PROJ-1593, PROJ-1603 | none | briefs/08-tool-answers-and-repository-checks.md |
| 9 | True states in the live view | PROJ-1550, PROJ-1599, PROJ-1600, PROJ-1598, PROJ-1597, PROJ-1601 | none | briefs/09-true-states-in-the-live-view.md |
| 10 | Approval of a plan | PROJ-1266, PROJ-1615 | none | briefs/10-approval-of-a-plan.md |
| 11 | Phases of a Decision | PROJ-1617 | none | briefs/11-phases-of-a-decision.md |
| 12 | State of a plan from its Issues | PROJ-1616 | 10, 11 | briefs/12-state-of-a-plan-from-its-issues.md |
| 13 | Correction of delivered plans | PROJ-1618, PROJ-1619 | 12 | briefs/13-correction-of-delivered-plans.md |
| 14 | Rights over machines and worker access | PROJ-1620, PROJ-1621 | 1 | briefs/14-rights-over-machines-and-worker-access.md |
| 15 | Rules of a launch without an answer | PROJ-1624, PROJ-1625 | 4 | briefs/15-rules-of-a-launch-without-an-answer.md |

Four run at a time, 1, 4, 2 and 6 first, because the credit is $75 for each 24 hours. Phases 10 and 11 come next. Phase 12 starts when 10 and 11 are ready, and Phase 13 when 12 is ready; neither waits for a merge. `guidance/duet-tasks.md` names what two phases touch.

## Out of scope

- New screens and new looks, except the dialog for an approval and the links between Decisions and phases, which use existing components.
- The redesign of the live view, which the owner does.
- The other open phases of `low-friction-agent-launches`. Phase 10 replaces only its Phase 8.
- Closing Runs and claims of another session (the rest of PROJ-1496).
- Queued agents in the plan map (PROJ-1549), which Phase 7 of `dependable-agent-tools` repaired.

## Risks and open questions

- Phase 1 can lock out a person's own tools if the owner of a session is found wrongly. Its Brief lists the cases, and the orchestrator tries them with two accounts.
- Phase 2 rewrites a status in stored rows. The orchestrator makes a backup first and compares the counts.
- Phase 5 moves the renewal of credentials into the daemon. A mistake ends the access of running workers, so both daemons are restarted only when no worker runs.
- Phase 10: an orchestrator can misread the words of a person and record a false approval. It covers Decisions only, names the chat and the session, and the setting `human` turns it off.
- Phase 12 runs after each change of an Issue. An Issue without a phase costs one query, and a failure never undoes the change of the Issue.
- Phase 13 changes many old records. A person sees the list first, and a backup comes before it.

## Verification

1. The changed tests, the database tests and the typecheck of each changed package pass, and no test is left that fails on `main`.
2. On both machines, after the release: a worker of three hours files its report, `--max-runtime` stops one, and a cancel takes effect within seconds.
3. With two accounts: a member cannot end the session of the other, control their private machine or revoke the access of their worker.
4. With the settings read blocked on a test copy, no worker starts.
5. A small test plan on live: import, approve in chat, close its Issues by hand without any worker. Its Decisions, phases, Plan and Run follow without another step.
6. A worker that tries to record an approval is refused.

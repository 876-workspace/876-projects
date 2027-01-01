---
title: Dependable agent work
---
Base: the release of `dependable-agent-tools` on `main`.
Integration branch: `feature/dependable-agent-work`
Goal: `dependable-agent-work`. Plan Issue: PROJ-1561

## Summary

While cloud agents repaired the agent tools, they wrote down 63 faults that were there before. The orchestrator compared each with the code. The serious ones: a teammate can end a session that is not theirs, a worker can start the queued work of another session, a launch ignores denied models when a read fails, open to-dos read as done, keys of some providers stay in reports, and a worker loses its access after two hours. This plan repairs all 63 in nine phases.

## Decisions

- [Who may change a session](decisions/D01-who-may-change-a-session.md)
- [No launch without its rules](decisions/D02-no-launch-without-its-rules.md)
- [Open to-dos stay open in the record](decisions/D03-open-to-dos-stay-open-in-the-record.md)
- [The daemon owns a worker until it ends](decisions/D04-the-daemon-owns-a-worker-until-it-ends.md)

## Phases

| Phase | Name | Issues | Needs | Brief |
| --- | --- | --- | --- | --- |
| 1 | Rights over sessions and machine commands | PROJ-1551, PROJ-1604, PROJ-1556, PROJ-1559, PROJ-1605, PROJ-1606 | none | briefs/01-rights-over-sessions-and-machine-commands.md |
| 2 | True record of an ended session | PROJ-1552, PROJ-1558, PROJ-1560, PROJ-1564, PROJ-1563 | none | briefs/02-true-record-of-an-ended-session.md |
| 3 | True answers about sessions and plans | PROJ-1562, PROJ-1565, PROJ-1610, PROJ-1568, PROJ-1567 | none | briefs/03-true-answers-about-sessions-and-plans.md |
| 4 | Launch rules that hold | PROJ-1554, PROJ-1555 | none | briefs/04-launch-rules-that-hold.md |
| 5 | Access and time limits of workers | PROJ-1557, PROJ-1572, PROJ-1566, PROJ-1573, PROJ-1570, PROJ-1571, PROJ-1576, PROJ-1575, PROJ-1607, PROJ-1608, PROJ-1609 | none | briefs/05-access-and-time-limits-of-workers.md |
| 6 | Reports and secrets of workers | PROJ-1553, PROJ-1574, PROJ-1577, PROJ-1580, PROJ-1579, PROJ-1578, PROJ-1581, PROJ-1602, PROJ-1584, PROJ-1613 | none | briefs/06-reports-and-secrets-of-workers.md |
| 7 | Safe setup and working checks | PROJ-1583, PROJ-1582, PROJ-1585, PROJ-1588, PROJ-1587, PROJ-1586, PROJ-1589, PROJ-1592, PROJ-1610, PROJ-1611, PROJ-1612 | none | briefs/07-safe-setup-and-working-checks.md |
| 8 | Tool answers and repository checks | PROJ-1591, PROJ-1590, PROJ-1594, PROJ-1596, PROJ-1595, PROJ-1593, PROJ-1603 | none | briefs/08-tool-answers-and-repository-checks.md |
| 9 | True states in the live view | PROJ-1550, PROJ-1599, PROJ-1600, PROJ-1598, PROJ-1597, PROJ-1601 | none | briefs/09-true-states-in-the-live-view.md |

Four run at a time, 1, 4, 2 and 6 first, because the credit is $75 for each 24 hours. `guidance/duet-tasks.md` names what two phases touch.

## Out of scope

- New screens and new looks.
- Closing Runs and claims of another session (the rest of PROJ-1496).
- Queued agents in the plan map (PROJ-1549), which Phase 7 of `dependable-agent-tools` repaired.

## Risks and open questions

- Phase 1 can lock out a person's own tools if the owner of a session is found wrongly. Its Brief lists the cases, and the orchestrator tries them with two accounts.
- Phase 2 rewrites a status in stored rows. The orchestrator makes a backup first and compares the counts.
- Phase 5 moves the renewal of credentials into the daemon. A mistake ends the access of running workers, so both daemons are restarted only when no worker runs.

## Verification

1. The changed tests, the database tests and the typecheck of each changed package pass, and no test is left that fails on `main`.
2. On both machines, after the release: a worker of three hours files its report, `--max-runtime` stops one, and a cancel takes effect within seconds.
3. With two accounts: a member cannot end the session of the other.
4. With the settings read blocked on a test copy, no worker starts.

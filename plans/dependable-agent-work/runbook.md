# Runbook

## Before the start

1. `dependable-agent-tools` is released.
2. Bring `feature/dependable-agent-work` up to `main`. Add faults that the reviews found since, as Issues and rows of the Briefs.
3. Import the plan again, then give the owner the prompt in `duet-prompt.txt`.

## Roles

- **Claude Duet** writes Phases 1, 2, 4 and 6 from Git. It reports nothing to 876 Projects.
- **Our own workers** write the others. Claude Sonnet at high effort, on `claude` and `claude2`, at most four at a time, in the order 10, 11, 5, 7, 14, 3, 12, 13. Sub-agents of the orchestrator, Sonnet at medium effort: 8 and 9. Grok: 15, on the branch of Phase 4. Claude reviews what Grok writes, and Grok reviews what Claude writes. The owner decided this on 2027-01-01. They do not commit.
- **The orchestrator** reviews, keeps the records, merges into `feature/dependable-agent-work` and releases once.
- **A model of another provider** (Grok, Codex or Gemini) reviews the newest commit of every pull request. Without that, no merge.

## Status

| Phase | Issues | Pull request | State |
| --- | --- | --- | --- |
| 1 | PROJ-1551, PROJ-1604, PROJ-1556, PROJ-1559, PROJ-1605, PROJ-1606 | #702 | back with Duet: five points of the review |
| 2 | PROJ-1552, PROJ-1558, PROJ-1560, PROJ-1564, PROJ-1563 | #705 | in review |
| 3 | PROJ-1562, PROJ-1565, PROJ-1569, PROJ-1568, PROJ-1567, PROJ-1622, PROJ-1623, PROJ-1626 | | not started |
| 4 | PROJ-1554, PROJ-1555 | #704 | in review |
| 5 | PROJ-1557, PROJ-1572, PROJ-1566, PROJ-1573, PROJ-1570, PROJ-1571, PROJ-1576, PROJ-1575, PROJ-1607, PROJ-1608, PROJ-1609 | | runs |
| 6 | PROJ-1553, PROJ-1574, PROJ-1577, PROJ-1580, PROJ-1579, PROJ-1578, PROJ-1581, PROJ-1602, PROJ-1584, PROJ-1613 | #703 | draft |
| 7 | PROJ-1583, PROJ-1582, PROJ-1585, PROJ-1588, PROJ-1587, PROJ-1589, PROJ-1592, PROJ-1610, PROJ-1611, PROJ-1612 | | runs |
| 8 | PROJ-1591, PROJ-1590, PROJ-1594, PROJ-1596, PROJ-1595, PROJ-1593, PROJ-1603 | | runs |
| 9 | PROJ-1550, PROJ-1599, PROJ-1600, PROJ-1598, PROJ-1597, PROJ-1601 | | runs |
| 10 | PROJ-1266, PROJ-1615 | | runs |
| 11 | PROJ-1617 | | runs |
| 12 | PROJ-1616 | | not started |
| 13 | PROJ-1618, PROJ-1619 | | not started |
| 14 | PROJ-1620, PROJ-1621 | | next free place, after Phase 1 is merged |
| 15 | PROJ-1624, PROJ-1625 | | runs, on the branch of Phase 4 |

## Each review

1. When a pull request opens, link it and set its Issues to In review.
2. Read the whole diff, the report and `findings/`. File each confirmed finding as its own Issue.
3. Run the checks of the Brief on the test machine, on the newest commit.
4. Phase 1: two accounts. Phase 2: the migration on a copy of the live rows. Phases 5 and 6: real Rex on both machines. Phase 7: each coding tool. Phases 9, 10 and 11: pictures to the owner. Phase 10: try each way to approve with a worker, a delegated credential and a second account. Phase 12: a plan whose Issues are closed by hand. Phase 13: the preview on a copy of the live rows.
5. When Phase 6 merges, one test file conflicts with Phase 2.
   Merge with a real merge, Phases 1, 2 and 4 first. Phases 10, 11, 12 and 13 merge in this order. Close the Issues in the same turn.

## Release

1. Ask the other orchestrators who releases 876 Projects.
2. Hold all launches until step 3 is complete on both machines: tools from before cannot read the new answer about settings (Phase 4), and the old API cannot store a canceled session after the migration (Phase 2).
   Before the migration, read the distinct `status` of `projects_executions` on live. Each must be in the list of the new check, or be `cancelled`. Back up the database. Apply the migrations.
3. Deploy the API, then the web app. Rebuild the tools on both machines and restart both daemons when no worker runs.
4. Do what Verification in the plan lists.
5. Publish the changed shared rules to 876 Projects, and run `eight76 guidance sync` in each repository.
6. Correct the old plans, project by project, with Widgets first: `eight76 plans reconcile --project <key>` without `--apply`. Give the owner one list with the counts and everything that stays proposed. Point out Decisions that the plan called "open to the owner", such as "Core decides every flag" in Widgets. After their yes, run it with `--apply --expect <digest>`, and read the records back.
7. Close the Issues, the Goal and the Run, and remove the branches and folders.

## Closing of this delivery, 2027-01-01

- The owner closes the delivery after the phases that were under way: 1, 2, 4 to 11, 15 and the repairs in 16. Phases 3, 12, 13 and 14 are not carried out. Their Issues stay in the backlog.
- Phase 16 is done by Claude Duet. One release follows, after all merges.

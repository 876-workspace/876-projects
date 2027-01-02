# Runbook

## Before the start

1. The owner gave the lead to the session that holds PROJ-1807, on 2027-01-02.
2. The early release of Phase 1 is approved (D06).
3. Read `eight76 usage snapshot --refresh` and `eight76 fleet board`. At most three workers at a time.

## Order

1. Here: Phase 2, then 3 and 6 side by side, then 7a. Then the first release.
2. Duet, from 2027-01-03 00:55 UTC: 4 and 5 side by side once 3 is merged, 7 once 7a is merged, then 8. Then the second release.

The prompt for Duet is `duet-prompt.txt`, its rules are `guidance/02-rules-for-duet.md`. Before it starts, the lead puts sample files of the four other tools without private text into `cli/src/daemon/mirror/sources/__fixtures__` and brings the status table up to date.

| Phase | Worker | Why |
| --- | --- | --- |
| 1 | Claude Sonnet high | Rights and a migration |
| 2 | Claude Sonnet high | Contract that the others use |
| 3 | Claude Sonnet high | The centre of the plan |
| 4 | Duet | The Brief names each part to replace |
| 5 | Duet | Readers that are tested on sample files |
| 6 | Own sub-agent of the lead, Sonnet high (owner, 2027-01-02) | Existing components |
| 7 | Duet | The script; the lead runs it on both machines |
| 7a | Own sub-agent of the lead, Sonnet high (owner, 2027-01-02) | Reads what Phase 3 reads already |
| 8 | Duet | Writes the text; the lead publishes it |

The owner lets the lead choose between high and medium for each phase (2027-01-02). High is for rights, migrations, the shared contract and the mirror itself. Small repairs after a review go out at medium.

## Status

| Phase | Issues | Pull request | State |
| --- | --- | --- | --- |
| 1a | PROJ-1710 | #728 | live on both machines, 2027-01-02 17:55 UTC |
| 1, 1b | PROJ-1710, PROJ-1803, PROJ-1809, PROJ-1511 | #730 | live, 2027-01-02 18:43 UTC |
| 2 | PROJ-1820, PROJ-1808, PROJ-1810, PROJ-1811 | #731 | merged into the feature branch |
| 3a | PROJ-1805 | #729 | merged into the feature branch |
| 3 | PROJ-1805, PROJ-1813, PROJ-1801 | #732 | merged into the feature branch |
| 4 | PROJ-1812, PROJ-1802, PROJ-1817, PROJ-1818, PROJ-1819, PROJ-1804 | | not started, for Duet |
| 5 | PROJ-1814, PROJ-1664, PROJ-1815, PROJ-1816, PROJ-1540 | | not started, for Duet |
| 6 | PROJ-1806 | | runs |
| 7 | PROJ-1821 | | not started, for Duet |
| 7a | PROJ-1830 | | command reviewed, the inbox joins after Phase 6 |
| 8 | PROJ-1822 | | not started, for Duet |

## Each review

1. One pull request for each phase, into the feature branch. Issues go to In review when it opens and to Done when it merges.
2. Read the whole diff. A model of another provider reviews the newest commit.
3. Phase 1: try the table of rights with two accounts, and the migration on a copy of the live rows. Count sessions and open Runs without a person before and after.
4. Phase 2: two machines on a test server, one with the token of the other.
5. Phase 3: run it on hz-main for an hour beside the old service with a home folder of its own, and read processor time and memory.
6. Phase 6: pictures to the owner before the merge.
7. File each confirmed defect from the reports.

## Release

There are two (D08). The first leaves out step 2 and proves points 2 to 5 and 7 of the verification by hand for Claude Code. Merge no pull request of Duet into the integration branch before the first release left it. Keep that branch until the second. Step 7 closes the Goal and the Run only after the second.

1. Ask the other orchestrators who releases 876 Projects.
2. Run the scripted comparison of Phase 7.
3. Hold launches. Back up the database, apply the migrations, deploy the API, then the web app.
4. Rebuild the tools on both machines and restart both services. Running chats need no restart, because each hook starts the new build. Between step 3 and this one the old tools go on sending lists, which the new API stores as lists by hand.
5. `eight76 check live-view` on both machines. Then the steps under Verification in the plan.
6. Write in PROJ-1499 which of its counts this plan covers.
7. Close the Issues, the Goal and the Run, and remove the worktrees and branches.

An early release of Phase 1: build the tools with Phase 1a on both machines and see a hook update accepted on a Run without a person. Then steps 1 and 3, for the API with Phases 1 and 1b. Never the API first: each new chat would lose its rights. Then let one orchestrator without an Issue launch a worker on an Issue without a Run, and check that its list still arrives.

## Going back

Phases 1 and 2 add columns and delete none, so the API from before runs on the new database. The local tools go back by a build of the commit before, on both machines.

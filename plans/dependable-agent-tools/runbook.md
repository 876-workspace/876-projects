# Runbook

## Roles

- **Claude Duet** writes the seven phases from Git. It reports nothing to 876 Projects.
- **The orchestrator** reviews, keeps the records, merges into `feature/dependable-agent-tools` and releases once.
- **A model of another provider** (Grok, Codex or Gemini) reviews the newest commit of every pull request. Without that, no merge.

## Status

| Phase | Issue | Pull request | State |
| --- | --- | --- | --- |
| 1 | PROJ-1544 | | not started |
| 2 | PROJ-1543, PROJ-1542, PROJ-1536 | | not started |
| 3 | PROJ-1546 | | not started |
| 4 | PROJ-1506 | | not started |
| 5 | PROJ-1500 | | not started |
| 6 | PROJ-1481, PROJ-1535, PROJ-1532, PROJ-1548 | | not started |
| 7 | PROJ-1547 | | not started |

## Each review

1. When a pull request opens, set its Issues to In review.
2. Read the whole diff, the report and `findings/`. File each confirmed finding as its own Issue.
3. Run the checks of the Brief on the test machine, on the newest commit.
4. Phase 2: two chats on one remote-control server, each with its own session. Phase 4: one launch in each direction between the machines. Phase 5: a worker with a model its account lacks. Phase 7: pictures to the owner.
5. Merge with a real merge, Phases 1 and 2 first. Close the Issues in the same turn.

## Release

1. Ask the other orchestrators who releases 876 Projects.
2. Merge `feature/dependable-agent-tools` into `main`. The label `integration-pr` is needed.
3. Deploy the API first: the new tools send stages that the old API refuses.
4. Let both machines rebuild their tools from `main`, restart both daemons when no worker is starting, and run `eight76 setup --yes --harness claude-code` for every Claude profile.
5. Check that no settings file names `876-record-check`, then remove `/usr/local/bin/876-record-check` on both machines.
6. Open chats keep their old tools until they restart. Tell the other orchestrators.
7. Do what Verification in the plan lists. Tell the other orchestrators as soon as the limit on workers is gone: their launches wait for it.
8. After one full day, count the refused calls again and write the number on PROJ-1545.

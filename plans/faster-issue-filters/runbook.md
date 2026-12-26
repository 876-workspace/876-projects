# Runbook

## State

Planned on 2026-12-26. Not started. The owner chooses who builds it: Claude Duet from the branch, or Codex and Sonnet workers.

| Phase | Branch | Status |
| --- | --- | --- |
| 1 | `feature/faster-issue-filters-01-views` | Not started |
| 2 | `feature/faster-issue-filters-02-counts` | Not started |
| 3 | `feature/faster-issue-filters-03-words` | Not started |
| 4 | None | After the release |

Every pull request goes into `feature/faster-issue-filters`. Its body ends the Summary with the lines `Issues:` and `Plan:`.

## Release, by the orchestrator

1. Take in main, run the typecheck of all packages and the database tests of Issues.
2. Deploy the API first: new tools send `words`, and the earlier API refuses it.
3. Merge to main, deploy the web app, and rebuild the tools on both machines.
4. Check on the live lists: the five views, the numbers for Type and Assignee, and "open bugs from last week assigned to me" on a phone.

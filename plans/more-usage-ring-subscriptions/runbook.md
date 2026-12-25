# Runbook

## Roles

- **Claude Duet** writes Phases 1, 6, 2, 3 and 4 in its cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge.
- **The orchestrator** reviews and merges each pull request, updates 876 Projects, releases, and writes Phase 5.

## Needed before the start

"One usage report format", merged.

## Status

| Phase | Branch | Needs | Pull request | Status |
| --- | --- | --- | --- | --- |
| 1 | `feature/more-usage-ring-subscriptions-01-connect-and-plans` |  | | After the plans above |
| 2 | `feature/more-usage-ring-subscriptions-02-opencode-go-and-minimax` | 1 | | After Phase 1 |
| 3 | `feature/more-usage-ring-subscriptions-03-glm-kimi-and-copilot` | 1 | | After Phase 1 |
| 4 | `feature/more-usage-ring-subscriptions-04-ring-accounts` | 1 | | After Phase 1 |
| 6 | `feature/more-usage-ring-subscriptions-06-detection` | 1 | | After Phase 1, before Phase 2 |
| 5 | None | Release | | After the release |

Every pull request goes into `feature/more-usage-ring-subscriptions`. Each branch starts from the one before it when that one is not merged yet.

## Review of each phase, by the orchestrator

1. Read the report and the changed files, then the parts with risk: money, access, keys and migrations.
2. Run the test files of the Brief and the typecheck of the touched packages.
3. Merge, move the phase's Issues to Done, import the report, and update the table above.

## Release, by the orchestrator

Check with the other orchestrators who releases the repository.

1. Merge main into the integration branch. Run the full typecheck and the changed tests.
2. Show the owner the screenshots of Phase 4.
3. Deploy the API and the catalog data, then merge to main and deploy the web app.
4. Connect the owner's OpenCode Go account with `eight76 accounts connect opencode-go`, and compare the three limits with the OpenCode Console.
5. Connect Vercel Token Pass the new way on one machine, and check that it stays one account.

## Resume

1. Read the table above and the open pull requests.
2. Review the oldest one that is in review.
3. When Duet stopped, start it again with `duet-prompt.txt`. It continues at the first phase that is not in review.
